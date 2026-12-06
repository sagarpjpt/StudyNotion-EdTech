const assert = require("node:assert/strict");
const { test } = require("node:test");
const Course = require("../models/Course");
const Section = require("../models/Section");
const SubSection = require("../models/SubSection");
const CourseProgress = require("../models/CourseProgress");
const { markLectureCompleted } = require("../controllers/SubSection");

const userId = "111111111111111111111111";
const courseId = "222222222222222222222222";
const lectureId = "333333333333333333333333";
const sectionId = "444444444444444444444444";
const request = { user: { userId }, body: { courseId, lectureId } };

function response() {
  return {
    code: 200,
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function mockCourse(context, course) {
  return context.mock.method(Course, "findOne", (filter) => {
    assert.deepEqual(filter, { _id: courseId, status: "Published", studentsEnrolled: userId });
    return {
      select(fields) {
        assert.equal(fields, "courseContent");
        return { lean: async () => course };
      },
    };
  });
}

function mockLesson(context, section, lesson) {
  const sectionLookup = context.mock.method(Section, "exists", async (filter) => {
    assert.deepEqual(filter, { _id: { $in: [sectionId] }, subSection: lectureId });
    return section;
  });
  const lessonLookup = context.mock.method(SubSection, "exists", async (filter) => {
    assert.deepEqual(filter, { _id: lectureId });
    return lesson;
  });
  return { sectionLookup, lessonLookup };
}

function mockProgress(context, progress) {
  const read = context.mock.method(CourseProgress, "findOne", async (filter) => {
    assert.deepEqual(filter, { userId, courseId });
    return progress;
  });
  const create = context.mock.method(CourseProgress, "create", async (record) => {
    assert.deepEqual(record, { userId, courseId, completedVideos: [lectureId] });
  });
  return { read, create };
}

test("invalid lesson reference is rejected before course lookup", async (context) => {
  const courseLookup = mockCourse(context, null);
  const res = response();
  await markLectureCompleted({ ...request, body: { courseId, lectureId: 12 } }, res);
  assert.equal(res.code, 400);
  assert.equal(courseLookup.mock.callCount(), 0);
});

test("a course outside the student's published enrollments cannot record progress", async (context) => {
  mockCourse(context, null);
  const { read, create } = mockProgress(context, null);
  const res = response();
  await markLectureCompleted(request, res);
  assert.equal(res.code, 404);
  assert.equal(read.mock.callCount(), 0);
  assert.equal(create.mock.callCount(), 0);
});

test("a lesson outside the selected course cannot record progress", async (context) => {
  mockCourse(context, { courseContent: [sectionId] });
  const { lessonLookup } = mockLesson(context, null, { _id: lectureId });
  const { read, create } = mockProgress(context, null);
  const res = response();
  await markLectureCompleted(request, res);
  assert.equal(res.code, 404);
  assert.equal(lessonLookup.mock.callCount(), 0);
  assert.equal(read.mock.callCount(), 0);
  assert.equal(create.mock.callCount(), 0);
});

test("a deleted lesson still referenced by a section cannot record progress", async (context) => {
  mockCourse(context, { courseContent: [sectionId] });
  mockLesson(context, { _id: sectionId }, null);
  const { read, create } = mockProgress(context, null);
  const res = response();
  await markLectureCompleted(request, res);
  assert.equal(res.code, 404);
  assert.equal(read.mock.callCount(), 0);
  assert.equal(create.mock.callCount(), 0);
});

test("an enrolled student can record the first completion for a lesson", async (context) => {
  mockCourse(context, { courseContent: [sectionId] });
  mockLesson(context, { _id: sectionId }, { _id: lectureId });
  const { create } = mockProgress(context, null);
  const res = response();
  await markLectureCompleted(request, res);
  assert.equal(res.code, 200);
  assert.equal(res.body.success, true);
  assert.equal(create.mock.callCount(), 1);
});

test("an enrolled student can update existing progress and retry a completed lesson", async (context) => {
  mockCourse(context, { courseContent: [sectionId] });
  mockLesson(context, { _id: sectionId }, { _id: lectureId });
  const progress = { completedVideos: [], async save() {} };
  const save = context.mock.method(progress, "save");
  const { create } = mockProgress(context, progress);
  for (let i = 0; i < 2; i += 1) {
    const res = response();
    await markLectureCompleted(request, res);
    assert.equal(res.code, 200);
    assert.deepEqual(res.body.completedVideos, [lectureId]);
  }
  assert.equal(save.mock.callCount(), 1);
  assert.equal(create.mock.callCount(), 0);
});
