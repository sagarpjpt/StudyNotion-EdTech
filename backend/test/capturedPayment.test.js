const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { test } = require("node:test");
const { connection } = require("mongoose");
const nodemailer = require("nodemailer");
const Course = require("../models/Course");
const Payment = require("../models/Payment");
const User = require("../models/User");

process.env.RAZORPAY_KEY_ID = "test-inert-key";
process.env.RAZORPAY_KEY_SECRET = "test-inert-secret";
process.env.RAZORPAY_WEBHOOK_SECRET = "test-inert-webhook";
const { verifySignature } = require("../controllers/Payments");

const userId = "111111111111111111111111";
const courseId = "222222222222222222222222";
const paymentId = "pay_fixture";
const user = { email: "student@example.test", firstName: "Sam", lastName: "Kim" };
const paymentEntity = {
  id: paymentId,
  order_id: "order_fixture",
  amount: 25000,
  currency: "INR",
  notes: { userId, courseIds: JSON.stringify([courseId, courseId]) },
};

function event(entity = paymentEntity) {
  return { event: "payment.captured", payload: { payment: { entity } } };
}

async function submit(payload, signatureOverride) {
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  const signature = crypto.createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET)
    .update(body).digest("hex");
  const res = {
    status(code) { this.code = code; return this; },
    json(response) { this.body = response; return this; },
  };
  await verifySignature({ body, headers: { "x-razorpay-signature": signatureOverride ?? signature } }, res);
  return res;
}

function mockDatabase(context, { failure = false, priorPayment = false, missingCourse = false } = {}) {
  const session = {};
  let paymentSaved = priorPayment;
  let enrollment = [];
  let courseMembers = [];
  let committed = false;
  const mailStates = [];

  function query(result) {
    return {
      select() { return this; },
      session(current) {
        assert.equal(current, session);
        return Promise.resolve(result);
      },
    };
  }

  const transaction = context.mock.method(connection, "transaction", async (callback) => {
    const snapshot = { paymentSaved, enrollment, courseMembers };
    committed = false;
    try {
      const result = await callback(session);
      committed = true;
      return result;
    } catch (error) {
      ({ paymentSaved, enrollment, courseMembers } = snapshot);
      throw error;
    }
  });
  context.mock.method(User, "findById", (id) => {
    assert.equal(id, userId);
    return query({ ...user, courses: enrollment });
  });
  context.mock.method(Course, "find", (filter) => {
    assert.deepEqual(filter, { _id: { $in: [courseId] } });
    return query(missingCourse ? [] : [{ _id: courseId, courseName: "Intro" }]);
  });
  context.mock.method(Payment, "exists", (filter) => {
    assert.deepEqual(filter, { razorpayPaymentId: paymentId });
    return query(paymentSaved ? { _id: "previous-record" } : null);
  });
  const savePayment = context.mock.method(Payment, "updateOne", async (filter, update, options) => {
    assert.match(filter._id, /^[a-f0-9]{24}$/);
    assert.equal(filter.razorpayPaymentId, paymentId);
    assert.equal(update.$setOnInsert.amount, 25000);
    assert.deepEqual(update.$setOnInsert.courseIds, [courseId]);
    assert.deepEqual(options, { upsert: true, session });
    paymentSaved = true;
  });
  const saveUser = context.mock.method(User, "updateOne", async (filter, update, options) => {
    assert.deepEqual(filter, { _id: userId });
    assert.deepEqual(update, { $addToSet: { courses: { $each: [courseId] } } });
    assert.deepEqual(options, { session });
    enrollment = [courseId];
  });
  const saveCourse = context.mock.method(Course, "updateMany", async (filter, update, options) => {
    assert.deepEqual(filter, { _id: { $in: [courseId] }, studentsEnrolled: { $ne: userId } });
    assert.deepEqual(update, { $addToSet: { studentsEnrolled: userId } });
    assert.deepEqual(options, { session });
    if (failure) throw new Error("mock course write failure");
    courseMembers = [userId];
  });
  const sendMail = context.mock.fn(async () => {
    mailStates.push({ committed, enrollment, courseMembers });
    throw new Error("mock email failure");
  });
  context.mock.method(nodemailer, "createTransport", () => ({ sendMail }));
  context.mock.method(console, "log", () => {});
  context.mock.method(console, "error", () => {});
  return {
    transaction, savePayment, saveUser, saveCourse, sendMail, mailStates,
    state: () => ({ paymentSaved, enrollment, courseMembers }),
  };
}

test("capture and replay persist enrollment once and attempt mail only after commit", async (context) => {
  const db = mockDatabase(context);
  assert.equal((await submit(event())).code, 200);
  assert.equal((await submit(event())).code, 200);
  assert.equal(db.savePayment.mock.callCount(), 1);
  assert.equal(db.saveUser.mock.callCount(), 1);
  assert.equal(db.sendMail.mock.callCount(), 2);
  assert.deepEqual(db.mailStates, Array(2).fill({
    committed: true, enrollment: [courseId], courseMembers: [userId],
  }));
  assert.deepEqual(db.state(), { paymentSaved: true, enrollment: [courseId], courseMembers: [userId] });
});

test("replay of a previously recorded payment repairs a missing enrollment", async (context) => {
  const db = mockDatabase(context, { priorPayment: true });
  assert.equal((await submit(event())).code, 200);
  assert.equal(db.savePayment.mock.callCount(), 0);
  assert.deepEqual(db.state(), { paymentSaved: true, enrollment: [courseId], courseMembers: [userId] });
});

test("a course write failure rolls back fulfillment and sends no email", async (context) => {
  const db = mockDatabase(context, { failure: true });
  assert.equal((await submit(event())).code, 500);
  assert.deepEqual(db.state(), { paymentSaved: false, enrollment: [], courseMembers: [] });
  assert.equal(db.sendMail.mock.callCount(), 0);
});

test("an unavailable course prevents enrollment and payment writes", async (context) => {
  const db = mockDatabase(context, { missingCourse: true });
  assert.equal((await submit(event())).code, 500);
  assert.equal(db.savePayment.mock.callCount(), 0);
  assert.equal(db.saveUser.mock.callCount(), 0);
  assert.equal(db.sendMail.mock.callCount(), 0);
});

test("invalid signatures and enrollment notes are rejected before database access", async (context) => {
  const db = mockDatabase(context);
  assert.equal((await submit(event(), "0".repeat(64))).code, 400);
  assert.equal((await submit(event(), "invalid")).code, 400);
  assert.equal((await submit(event({ ...paymentEntity, notes: { userId, courseIds: "[]" } }))).code, 400);
  assert.equal(db.transaction.mock.callCount(), 0);
});
