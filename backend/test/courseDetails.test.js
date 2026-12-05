const assert = require("node:assert/strict");
const { test } = require("node:test");
const Course = require("../models/Course");
const { getCourseDetails, getLearnCourseDetails, getEditCourseDetails } = require("../controllers/Course");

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
