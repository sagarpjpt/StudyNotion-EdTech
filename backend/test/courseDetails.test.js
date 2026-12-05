const assert = require("node:assert/strict");
const { test } = require("node:test");
const Course = require("../models/Course");
const CourseProgress = require("../models/CourseProgress");
const User = require("../models/User");
const { getCourseDetails, getLearnCourseDetails, getEditCourseDetails, getStudentEnrolledCourses } = require("../controllers/Course");

const courseId = "111111111111111111111111";
const actorId = "222222222222222222222222";

test("catalog details select a public outline; learning and editing are separately scoped", async (context) => {
  let last;
  let selected;
  context.mock.method(Course, "findOne", (filter) => {
    last = filter;
    const populated = [];
    selected = populated;
    const query = {
      populate(field) {
        populated.push(field);
        return query;
      },
      exec: async () => filter.instructor || filter.studentsEnrolled ? null : { _id: courseId },
    };
    return query;
  });
  const req = { params: { courseId }, user: { userId: actorId } };
  const res = {
    headers: {},
    set(key, value) { this.headers[key] = value; },
    status(code) { this.code = code; return this; },
    json(body) { return body; },
  };

  await getCourseDetails(req, res);
  assert.equal(res.code, 200);
  assert.deepEqual(last, { _id: courseId, status: "Published" });
  assert.equal(selected.find(({ path }) => path === "courseContent").populate.select, "title timeDuration description");
  assert.equal(selected.find(({ path }) => path === "instructor").select, "firstName lastName image additionalDetails");

  await getLearnCourseDetails(req, res);
  assert.equal(res.code, 404);
  assert.deepEqual(last, { _id: courseId, status: "Published", studentsEnrolled: actorId });
  assert.match(selected.find(({ path }) => path === "courseContent").populate.select, /videoUrl/);
  assert.equal(res.headers["Cache-Control"], "private, no-store");

  await getEditCourseDetails(req, res);
  assert.equal(res.code, 404);
  assert.deepEqual(last, { _id: courseId, instructor: actorId });
  assert.match(selected.find(({ path }) => path === "courseContent").populate.select, /videoUrl/);

  const before = last;
  await getEditCourseDetails({ ...req, params: { courseId: "invalid" } }, res);
  assert.equal(res.code, 400);
  assert.equal(last, before);
});


test("the enrolled-course dashboard requests only published memberships and lesson outline fields", async (context) => {
  const lesson = { _id: "333333333333333333333333", title: "Intro", timeDuration: "60" };
  const course = { _id: courseId, courseContent: [{ subSection: [lesson] }] };
  const student = {
    courses: [{ ...course, toObject: () => course }],
  };

  let population;
  context.mock.method(User, "findById", (userId) => {
    assert.equal(userId, actorId);
    return {
      populate(options) {
        population = options;
        return this;
      },
      exec: async () => student,
    };
  });

  context.mock.method(CourseProgress, "findOne", async (filter) => {
    assert.deepEqual(filter, { userId: actorId, courseId });
    return { completedVideos: [lesson._id] };
  });

  const res = {
    headers: {},
    set(key, value) { this.headers[key] = value; },
    status(code) { this.code = code; return this; },
    json(body) { return body; },
  };

  const result = await getStudentEnrolledCourses({ user: { userId: actorId } }, res);
  assert.equal(res.code, 200);
  assert.equal(res.headers["Cache-Control"], "private, no-store");
  assert.equal(population.path, "courses");
  assert.deepEqual(population.match, { status: "Published", studentsEnrolled: actorId });
  assert.deepEqual(population.populate, {
    path: "courseContent",
    populate: { path: "subSection", select: "title timeDuration" },
  });
  assert.deepEqual(result.courses[0].courseContent[0].subSection, [lesson]);
  assert.equal(result.courses[0].totalLectures, 1);
  assert.equal(result.courses[0].progressPercentage, 100);
});
