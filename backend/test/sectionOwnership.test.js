const assert = require("node:assert/strict");
const { test } = require("node:test");
const Course = require("../models/Course");
const Section = require("../models/Section");
const { createSection, updateSection, deleteSection } = require("../controllers/Section");

const userId = "111111111111111111111111";
const otherInstructor = "222222222222222222222222";
const courseId = "333333333333333333333333";
const sectionId = "444444444444444444444444";
const ownerFilter = { _id: courseId, instructor: userId };

async function call(handler, body) {
  const res = {
    status(code) { this.code = code; return this; },
    json(payload) { this.body = payload; return this; },
  };
  await handler({ user: { userId }, body }, res);
  return res;
}

function mockSectionCourses(context, courses) {
  context.mock.method(Course, "find", (filter) => {
    assert.deepEqual(filter, { courseContent: sectionId });
    return {
      select(fields) {
        assert.equal(fields, "instructor");
        return this;
      },
      limit(count) {
        assert.equal(count, 2);
        return this;
      },
      lean: async () => courses,
    };
  });
}

test("creation checks course ownership before creating a section", async (context) => {
  context.mock.method(Course, "exists", async (filter) => {
    assert.deepEqual(filter, ownerFilter);
    return null;
  });
  const create = context.mock.method(Section, "create", async () => {});
  assert.equal((await call(createSection, { courseId, sectionName: "Intro" })).code, 404);
  assert.equal(create.mock.callCount(), 0);
});

test("owners can add a section and receive the populated builder response", async (context) => {
  const course = { _id: courseId, courseContent: [{ _id: sectionId, sectionName: "Intro" }] };
  context.mock.method(Course, "exists", async () => ({ _id: courseId }));
  context.mock.method(Section, "create", async (data) => {
    assert.deepEqual(data, { sectionName: "Intro" });
    return { _id: sectionId, ...data };
  });
  context.mock.method(Course, "findOneAndUpdate", (filter, update) => {
    assert.deepEqual(filter, ownerFilter);
    assert.deepEqual(update, { $push: { courseContent: sectionId } });
    return { populate: async () => course };
  });
  const res = await call(createSection, { courseId, sectionName: " Intro " });
  assert.equal(res.code, 201);
  assert.deepEqual(res.body.courseDetails, course);
});

test("creation removes the unused section if its course disappears before linking", async (context) => {
  context.mock.method(Course, "exists", async () => ({ _id: courseId }));
  context.mock.method(Section, "create", async () => ({ _id: sectionId }));
  context.mock.method(Course, "findOneAndUpdate", () => ({ populate: async () => null }));
  const cleanup = context.mock.method(Section, "deleteOne", async (filter) => {
    assert.deepEqual(filter, { _id: sectionId });
  });
  assert.equal((await call(createSection, { courseId, sectionName: "Intro" })).code, 404);
  assert.equal(cleanup.mock.callCount(), 1);
});

test("another instructor's sections cannot be renamed or deleted", async (context) => {
  mockSectionCourses(context, [{ _id: courseId, instructor: otherInstructor }]);
  const rename = context.mock.method(Section, "findByIdAndUpdate", async () => {});
  const unlink = context.mock.method(Course, "updateOne", async () => {});
  const remove = context.mock.method(Section, "deleteOne", async () => {});
  assert.equal((await call(updateSection, { sectionId, sectionName: "Intro" })).code, 404);
  assert.equal((await call(deleteSection, { sectionId })).code, 404);
  assert.equal(rename.mock.callCount(), 0);
  assert.equal(unlink.mock.callCount(), 0);
  assert.equal(remove.mock.callCount(), 0);
});

test("owners can rename a section and unlink it before deletion", async (context) => {
  mockSectionCourses(context, [{ _id: courseId, instructor: userId }]);
  const updated = { _id: sectionId, sectionName: "Final project" };
  context.mock.method(Section, "findByIdAndUpdate", async (id, data) => {
    assert.equal(id, sectionId);
    assert.deepEqual(data, { sectionName: updated.sectionName });
    return updated;
  });
  const unlink = context.mock.method(Course, "updateOne", async (filter, update) => {
    assert.deepEqual(filter, { ...ownerFilter, courseContent: sectionId });
    assert.deepEqual(update, { $pull: { courseContent: sectionId } });
    return { modifiedCount: 1 };
  });
  const remove = context.mock.method(Section, "deleteOne", async (filter) => {
    assert.equal(unlink.mock.callCount(), 1);
    assert.deepEqual(filter, { _id: sectionId });
  });
  const rename = await call(updateSection, { sectionId, sectionName: " Final project " });
  assert.equal(rename.code, 200);
  assert.deepEqual(rename.body.updatedSection, updated);
  assert.equal((await call(deleteSection, { sectionId })).code, 200);
  assert.equal(remove.mock.callCount(), 1);
});

test("deletion leaves the section document alone if the owner no longer links it", async (context) => {
  mockSectionCourses(context, [{ _id: courseId, instructor: userId }]);
  context.mock.method(Course, "updateOne", async () => ({ modifiedCount: 0 }));
  const remove = context.mock.method(Section, "deleteOne", async () => {});
  assert.equal((await call(deleteSection, { sectionId })).code, 404);
  assert.equal(remove.mock.callCount(), 0);
});
