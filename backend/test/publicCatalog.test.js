const assert = require("node:assert/strict");
const { test } = require("node:test");
const { Types } = require("mongoose");
const Category = require("../models/Category");
const Course = require("../models/Course");
const User = require("../models/User");
const { categoryPageDetails, getAllCategory } = require("../controllers/Category");

const id = () => new Types.ObjectId();
const instructor = id();
const selectedCategory = id();
const otherCategory = id();
const published = id();
const related = id();
const draft = id();
const review = id();
const categories = [
  { _id: selectedCategory, name: "Backend", description: "APIs", course: [published, draft] },
  { _id: otherCategory, name: "Frontend", description: "Interfaces", course: [related] },
];
const courseCard = {
  instructor,
  price: 500,
  thumbnail: "https://example.test/course.webp",
  ratingAndReviews: [review],
};
const courses = [
  { ...courseCard, _id: published, courseName: "Go APIs", status: "Published", studentsEnrolled: [id()] },
  { ...courseCard, _id: related, courseName: "React UI", status: "Published", studentsEnrolled: [] },
  { ...courseCard, _id: draft, courseName: "Draft", status: "Draft", studentsEnrolled: [] },
];

function mockCollection(context, model, records) {
  const read = (filter, { projection } = {}) => records
    .filter((record) => Object.entries(filter).every(([key, condition]) => {
      if (condition?.$in) return condition.$in.some((value) => String(value) === String(record[key]));
      if (condition?.$ne) return String(condition.$ne) !== String(record[key]);
      return String(condition) === String(record[key]);
    }))
    .map((record) => Object.fromEntries(Object.entries(record).filter(([key]) =>
      !projection || key === "_id" || projection[key] === 1
    )));

  context.mock.method(model.collection, "find", (filter, options) => ({
    toArray: async () => read(filter, options),
  }));
  context.mock.method(model.collection, "findOne", async (filter, options) =>
    read(filter, options)[0] ?? null);
}

function response() {
  return {
    status(code) { this.code = code; return this; },
    json(body) { this.body = JSON.parse(JSON.stringify(body)); return this; },
  };
}

test("all three catalog groups return only published course cards and public instructor names", async (context) => {
  mockCollection(context, Category, categories);
  mockCollection(context, Course, courses);
  mockCollection(context, User, [{
    _id: instructor,
    firstName: "Casey",
    lastName: "Ng",
    email: "casey@example.test",
    password: "test-only-placeholder",
    token: "test-only-placeholder",
  }]);

  const res = response();
  await categoryPageDetails({ params: { categoryId: String(selectedCategory) } }, res);
  assert.equal(res.code, 200);
  const { categoryDetails, differentCategory, topSellingCourses } = res.body.data;
  assert.equal(categoryDetails.name, "Backend");
  assert.equal(categoryDetails.description, "APIs");
  assert.deepEqual(categoryDetails.course.map(({ _id }) => _id), [String(published)]);
  assert.deepEqual(differentCategory.flatMap(({ course }) => course.map(({ _id }) => _id)), [String(related)]);
  assert.deepEqual(topSellingCourses.map(({ _id }) => _id).sort(), [String(published), String(related)].sort());

  for (const course of [...categoryDetails.course, ...differentCategory[0].course, ...topSellingCourses]) {
    assert.deepEqual(Object.keys(course).sort(), [
      "_id", "courseName", "instructor", "price", "ratingAndReviews", "thumbnail",
    ]);
    assert.deepEqual(course.instructor, { _id: String(instructor), firstName: "Casey", lastName: "Ng" });
    assert.deepEqual(course.ratingAndReviews, [String(review)]);
    assert.equal(course.price, 500);
  }
});

test("the category list keeps navigation fields without references to unpublished courses", async (context) => {
  mockCollection(context, Category, categories);
  const res = response();
  await getAllCategory({}, res);
  assert.equal(res.code, 200);
  assert.deepEqual(res.body.categories, categories.map(({ _id, name, description }) => ({
    _id: String(_id), name, description,
  })));
});
