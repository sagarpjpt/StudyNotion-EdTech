const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const express = require("express");
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");
const { Types } = require("mongoose");
const Course = require("../models/Course");
const User = require("../models/User");

// The real SDK is initialized with inert test values. Orders are stubbed below.
process.env.RAZORPAY_KEY_ID = "checkout-test-key";
process.env.RAZORPAY_KEY_SECRET = "checkout-test-secret";
process.env.JWT_SECRET = "checkout-test-session";

const { instance } = require("../config/razorpay");
const paymentRoutes = require("../routes/paymentRoutes");

const studentId = new Types.ObjectId();
const otherId = new Types.ObjectId();
const formerStudent = new Types.ObjectId();
const available = { _id: new Types.ObjectId(), price: 19.99, status: "Published", studentsEnrolled: [] };
const otherCourse = { _id: new Types.ObjectId(), price: 10, status: "Published", studentsEnrolled: [] };
const draft = { _id: new Types.ObjectId(), price: 20, status: "Draft", studentsEnrolled: [] };
const enrolledOnCourse = { ...otherCourse, _id: new Types.ObjectId(), studentsEnrolled: [studentId] };
const enrolledOnStudent = { ...otherCourse, _id: new Types.ObjectId() };
const invalidPrice = { ...otherCourse, _id: new Types.ObjectId(), price: -10 };
const catalog = [available, otherCourse, draft, enrolledOnCourse, enrolledOnStudent, invalidPrice];

let server;
let origin;
let orders = [];

before(async (context) => {
  context.mock.method(User, "findById", (userId) => ({
    select: async () => {
      if (studentId.equals(userId)) {
        return { _id: studentId, accountType: "Student", courses: [enrolledOnStudent._id] };
      }
      if (formerStudent.equals(userId)) {
        return { _id: formerStudent, accountType: "Instructor", courses: [] };
      }
      assert.fail("Checkout must use the authenticated account");
    },
  }));

  context.mock.method(Course, "find", (query) => ({
    select: async () => catalog.filter((course) =>
      query._id.$in.includes(String(course._id)) && query.status === course.status
    ),
  }));

  context.mock.method(instance.orders, "create", async (options) => {
    orders.push(options);
    return { id: "order_stub", amount: options.amount, currency: options.currency };
  });

  const app = express();
  app.use(express.json(), cookieParser());
  app.use(paymentRoutes);
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
});

function session(userId = studentId, role = "Student") {
  return jwt.sign({ userId: String(userId), role }, process.env.JWT_SECRET);
}

async function checkout(body, headers = { authorization: `Bearer ${session()}` }) {
  orders = [];
  const response = await fetch(`${origin}/capturepayment`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

test("checkout requires an authenticated student with a current student account", async () => {
  assert.equal((await checkout({ courseId: available._id }, {})).status, 401);
  assert.equal(orders.length, 0);
  assert.equal((await checkout({ courseId: available._id }, {
    authorization: `Bearer ${session(otherId, "Instructor")}`,
  })).status, 403);
  assert.equal(orders.length, 0);
  assert.equal((await checkout({ courseId: available._id }, {
    authorization: `Bearer ${session(formerStudent)}`,
  })).status, 403);
  assert.equal(orders.length, 0);
});

test("single-course checkout binds the order to the authenticated student", async () => {
  const result = await checkout({ courseId: available._id, userId: otherId }, {
    cookie: `token=${session()}`,
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.orderId, "order_stub");
  assert.equal(result.body.amount, 1999);
  assert.equal(orders.length, 1);
  assert.deepEqual(orders[0].notes, {
    userId: String(studentId),
    courseIds: JSON.stringify([available._id]),
  });
});

test("cart checkout deduplicates IDs and skips courses already on either enrollment record", async () => {
  const result = await checkout({
    courseIds: [available._id, String(available._id).toUpperCase(), otherCourse._id, enrolledOnCourse._id, enrolledOnStudent._id],
  });
  assert.equal(result.status, 200);
  assert.equal(result.body.amount, 2999);
  assert.deepEqual(result.body.courses.map(({ _id }) => _id), [available._id, otherCourse._id].map(String));
  assert.deepEqual(JSON.parse(orders[0].notes.courseIds), [available._id, otherCourse._id].map(String));
  assert.equal((await checkout({ courseIds: [enrolledOnCourse._id, enrolledOnStudent._id] })).status, 400);
  assert.equal(orders.length, 0);
});

test("draft, missing, and invalid course selections never create an order", async () => {
  for (const [body, status] of [
    [{ courseIds: [available._id, draft._id] }, 404],
    [{ courseId: new Types.ObjectId() }, 404],
    [{ courseId: "invalid" }, 400],
    [{ courseIds: [] }, 400],
  ]) {
    assert.equal((await checkout(body)).status, status);
    assert.equal(orders.length, 0);
  }
});


test("invalid catalog pricing stops checkout before contacting the gateway", async () => {
  assert.equal((await checkout({ courseIds: [available._id, invalidPrice._id] })).status, 400);
  assert.equal(orders.length, 0);
});
