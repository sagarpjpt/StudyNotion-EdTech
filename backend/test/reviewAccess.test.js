const assert = require("node:assert/strict");
const { test } = require("node:test");
const Course = require("../models/Course");
const User = require("../models/User");
const RatingAndReview = require("../models/RatingAndReview");
const { createRatingAndReview } = require("../controllers/RatingAndReview");

const userId = "111111111111111111111111";
const courseId = "222222222222222222222222";
const reviewId = "333333333333333333333333";
const otherId = "444444444444444444444444";

async function submit(body = {}) {
  const res = {
    status(code) { this.code = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  await createRatingAndReview({
    user: { userId, role: "Student" },
    body: { courseId, rating: 5, review: " Great course ", ...body },
  }, res);
  return res;
}

function setup(context, { student = true, enrolled = true, duplicate = false } = {}) {
  const userLookup = context.mock.method(User, "exists", async (filter) => {
    assert.deepEqual(filter, { _id: userId, accountType: "Student" });
    return student ? { _id: userId } : null;
  });
  const courseLookup = context.mock.method(Course, "exists", async (filter) => {
    assert.deepEqual(filter, { _id: courseId, status: "Published", studentsEnrolled: userId });
    return enrolled ? { _id: courseId } : null;
  });
  const existingReview = context.mock.method(RatingAndReview, "findOne", async (filter) => {
    assert.deepEqual(filter, { user: userId, course: courseId });
    return duplicate ? { _id: reviewId } : null;
  });
  const create = context.mock.method(RatingAndReview, "create", async (record) => {
    assert.deepEqual(record, { user: userId, course: courseId, rating: 5, review: "Great course" });
    return { _id: reviewId, ...record };
  });
  const link = context.mock.method(Course, "findByIdAndUpdate", async (id, update) => {
    assert.equal(id, courseId);
    assert.deepEqual(update, { $push: { ratingAndReviews: reviewId } });
  });
  return { userLookup, courseLookup, existingReview, create, link };
}

test("review is saved and linked for the authenticated enrolled student", async (context) => {
  const { create, link } = setup(context);
  const res = await submit({ rating: "5", userId: otherId });
  assert.equal(res.code, 201);
  assert.equal(res.body.data.user, userId);
  assert.equal(create.mock.callCount(), 1);
  assert.equal(link.mock.callCount(), 1);
});

test("a review can be submitted without a client-provided author", async (context) => {
  setup(context);
  const res = await submit();
  assert.equal(res.code, 201);
  assert.equal(res.body.data.user, userId);
});

test("an unavailable enrollment does not read or write reviews", async (context) => {
  const { existingReview, create, link } = setup(context, { enrolled: false });
  assert.equal((await submit()).code, 404);
  assert.equal(existingReview.mock.callCount(), 0);
  assert.equal(create.mock.callCount(), 0);
  assert.equal(link.mock.callCount(), 0);
});

test("a session for an account that is no longer a student cannot publish reviews", async (context) => {
  const { courseLookup, create } = setup(context, { student: false });
  assert.equal((await submit()).code, 403);
  assert.equal(courseLookup.mock.callCount(), 0);
  assert.equal(create.mock.callCount(), 0);
});

test("duplicate reviews are checked for the authenticated author", async (context) => {
  const { existingReview, create, link } = setup(context, { duplicate: true });
  assert.equal((await submit({ userId: otherId })).code, 400);
  assert.equal(existingReview.mock.callCount(), 1);
  assert.equal(create.mock.callCount(), 0);
  assert.equal(link.mock.callCount(), 0);
});

test("invalid inputs fail before checking enrollment", async (context) => {
  const { userLookup, courseLookup } = setup(context);
  for (const body of [{ courseId: "invalid" }, { rating: " " }, { rating: true }, { rating: 6 }, { review: " " }]) {
    assert.equal((await submit(body)).code, 400);
  }
  assert.equal(userLookup.mock.callCount(), 0);
  assert.equal(courseLookup.mock.callCount(), 0);
});
