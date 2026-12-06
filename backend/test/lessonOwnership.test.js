const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const Course = require("../models/Course");
const Section = require("../models/Section");
const SubSection = require("../models/SubSection");
const lessonController = require("../controllers/SubSection");

const instructor = "111111111111111111111111";
const otherInstructor = "222222222222222222222222";
const section = "333333333333333333333333";
const otherSection = "444444444444444444444444";
const lesson = "555555555555555555555555";
const secret = "inert-lesson-ownership-test";
const originalSecret = process.env.JWT_SECRET;

let server;
let origin;
let calls;
let sections;
let courses;
let lessonExists;

function query(records) {
  return {
    select() { return this; },
    limit() { return this; },
    lean: async () => records,
  };
}

before(async (context) => {
  process.env.JWT_SECRET = secret;
  context.mock.method(Section, "find", (filter) => {
    if (filter._id) return query(sections.filter(({ _id }) => _id === filter._id));
    assert.deepEqual(filter, { subSection: lesson });
    return query(sections);
  });
  context.mock.method(Course, "find", (filter) => {
    assert.deepEqual(filter, { courseContent: section });
    return query(courses);
  });
  context.mock.method(SubSection, "exists", async (filter) => {
    assert.deepEqual(filter, { _id: lesson });
    return lessonExists ? { _id: lesson } : null;
  });
  for (const name of ["createSubSection", "updateSubSection", "deleteSubSection"]) {
    context.mock.method(lessonController, name, (req, res) => {
      calls.push(name);
      res.json({ success: true });
    });
  }

  const app = express();
  app.use(express.json());
  app.use(require("../routes/courseRoutes"));
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
  if (server) await new Promise((resolve) => server.close(resolve));
});

async function request(method, path, body, options = {}) {
  calls = [];
  sections = options.sections ?? [{ _id: section }];
  courses = options.courses ?? [{ instructor }];
  lessonExists = options.lessonExists ?? true;
  const token = jwt.sign({ userId: options.actor ?? instructor, role: options.role ?? "Instructor" }, secret);
  const res = await fetch(origin + path, {
    method,
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.status;
}

test("the owner can create, edit by lesson ID, and delete through the existing routes", async () => {
  for (const [method, path, body, handler] of [
    ["POST", "/add-subsection", { sectionId: section }, "createSubSection"],
    ["PUT", "/update-subsection", { subSectionId: lesson }, "updateSubSection"],
    ["DELETE", "/delete-subsection", { subSectionId: lesson, sectionId: section }, "deleteSubSection"],
  ]) {
    assert.equal(await request(method, path, body), 200);
    assert.deepEqual(calls, [handler]);
  }
});

test("instructors cannot change lessons in a course owned by another instructor", async () => {
  for (const [method, path, body] of [
    ["POST", "/add-subsection", { sectionId: section }],
    ["PUT", "/update-subsection", { subSectionId: lesson }],
    ["DELETE", "/delete-subsection", { subSectionId: lesson, sectionId: section }],
  ]) {
    assert.equal(await request(method, path, body, { actor: otherInstructor }), 404);
    assert.deepEqual(calls, []);
  }
});

test("deleting requires the supplied section to match the lesson's parent", async () => {
  assert.equal(await request("DELETE", "/delete-subsection", { subSectionId: lesson, sectionId: otherSection }), 404);
  assert.deepEqual(calls, []);
});

test("missing and ambiguous course membership and deleted lessons are denied", async () => {
  for (const options of [
    { courses: [] },
    { courses: [{ instructor }, { instructor: otherInstructor }] },
    { sections: [{ _id: section }, { _id: otherSection }] },
    { lessonExists: false },
  ]) {
    assert.equal(await request("PUT", "/update-subsection", { subSectionId: lesson }, options), 404);
    assert.deepEqual(calls, []);
  }
});

test("invalid identifiers and non-instructor roles stop before mutation", async () => {
  assert.equal(await request("POST", "/add-subsection", { sectionId: "invalid" }), 400);
  assert.deepEqual(calls, []);
  assert.equal(await request("PUT", "/update-subsection", { subSectionId: lesson }, { role: "Student" }), 403);
  assert.deepEqual(calls, []);
});
