const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const Course = require("../models/Course");
const Section = require("../models/Section");
const SubSection = require("../models/SubSection");
const Transcript = require("../models/LessonTranscript");
const { createInstructorTranscriptRouter } = require("../routes/instructorTranscriptRoutes");

const instructor = "111111111111111111111111";
const other = "222222222222222222222222";
const course = "333333333333333333333333";
const section = "444444444444444444444444";
const lesson = "555555555555555555555555";
const secret = "test-only-instructor-transcript-secret";
const originalSecret = process.env.JWT_SECRET;
const passages = [{ startSeconds: 0, text: "First passage" }, { startSeconds: 60, text: "Second passage" }];
const videoUrl = "https://cdn.example/current-lesson.mp4";

let server;
let origin;
let approved;
let writes;
let lessonLinked;

before(async (context) => {
  process.env.JWT_SECRET = secret;
  context.mock.method(Course, "exists", async (filter) => {
    assert.equal(filter._id, course);
    assert.equal(filter.courseContent, section);
    return filter.instructor === instructor ? { _id: course } : null;
  });
  context.mock.method(Section, "exists", async (filter) => {
    assert.deepEqual(filter, { _id: section, subSection: lesson });
    return lessonLinked ? { _id: section } : null;
  });
  context.mock.method(SubSection, "findOne", (filter, select) => {
    assert.deepEqual(filter, { _id: lesson });
    assert.equal(select, "videoUrl");
    return { lean: async () => ({ videoUrl }) };
  });
  context.mock.method(Transcript, "findOne", (filter, select) => {
    assert.deepEqual(filter, { lessonId: lesson });
    assert.equal(select, "passages sourceVideoUrl");
    return { lean: async () => approved };
  });
  context.mock.method(Transcript, "init", async () => {});
  context.mock.method(Transcript, "updateOne", async (filter, update, options) => {
    assert.deepEqual(filter, { lessonId: lesson });
    assert.deepEqual(options, { upsert: true });
    assert.equal(update.$set.approvedBy, instructor);
    assert.equal(update.$set.sourceVideoUrl, videoUrl);
    writes += 1;
    approved = {
      passages: JSON.parse(JSON.stringify(update.$set.passages)),
      sourceVideoUrl: update.$set.sourceVideoUrl,
    };
  });
  context.mock.method(Transcript, "deleteOne", async (filter) => {
    assert.deepEqual(filter, { lessonId: lesson });
    writes += 1;
    approved = null;
  });

  const app = express();
  app.use(express.json());
  app.use(createInstructorTranscriptRouter());
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (originalSecret === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = originalSecret;
  if (server) await new Promise((resolve) => server.close(resolve));
});

function reset() {
  approved = null;
  writes = 0;
  lessonLinked = true;
}

async function request(method, { data, actor = instructor, role = "Instructor" } = {}) {
  return fetch(`${origin}/${course}/sections/${section}/lessons/${lesson}`, {
    method,
    headers: {
      authorization: `Bearer ${jwt.sign({ userId: actor, role }, secret)}`,
      "content-type": "application/json",
    },
    body: data === undefined ? undefined : JSON.stringify(data),
  });
}

test("the instructor can approve, reload, and withdraw a transcript", async () => {
  reset();
  const beforeApproval = await request("GET");
  assert.deepEqual(await beforeApproval.json(), { passages: [], approvedForCurrentVideo: false });
  const saved = await request("PUT", { data: { passages, reviewedVideoUrl: videoUrl } });
  assert.equal(saved.status, 200);
  assert.match(saved.headers.get("cache-control"), /no-store/);
  assert.deepEqual(await saved.json(), { passages, approvedForCurrentVideo: true });
  assert.deepEqual(await (await request("GET")).json(), { passages, approvedForCurrentVideo: true });
  assert.equal((await request("DELETE")).status, 204);
  assert.deepEqual(await (await request("GET")).json(), { passages: [], approvedForCurrentVideo: false });
  assert.equal(writes, 2);
});

test("students and other instructors cannot read or change an instructor transcript", async () => {
  reset();
  for (const method of ["GET", "PUT", "DELETE"]) {
    assert.equal((await request(method, { role: "Student" })).status, 403);
    assert.equal((await request(method, { actor: other })).status, 404);
  }
  assert.equal(writes, 0);
});

test("a lesson must be linked to the section in the route", async () => {
  reset();
  lessonLinked = false;
  assert.equal((await request("PUT", { data: { passages } })).status, 404);
  assert.equal(writes, 0);
});

test("a transcript approved for an earlier recording remains editable but is not current", async () => {
  reset();
  approved = { passages, sourceVideoUrl: "https://cdn.example/old-lesson.mp4" };
  assert.deepEqual(await (await request("GET")).json(), {
    passages,
    approvedForCurrentVideo: false,
  });
  assert.equal(writes, 0);
});

test("approval requires the same recording the instructor reviewed", async () => {
  reset();
  approved = { passages, sourceVideoUrl: videoUrl };
  const draft = [{ startSeconds: 0, text: "Unrelated recording" }];
  assert.equal((await request("PUT", { data: { passages: draft } })).status, 400);
  assert.equal((await request("PUT", {
    data: { passages: draft, reviewedVideoUrl: "https://cdn.example/old-lesson.mp4" },
  })).status, 409);
  assert.equal(writes, 0);
  assert.deepEqual(approved, { passages, sourceVideoUrl: videoUrl });
});

test("malformed and out-of-order passages cannot replace an approved transcript", async () => {
  reset();
  approved = { passages, sourceVideoUrl: videoUrl };
  for (const invalid of [
    [],
    [{ startSeconds: "0", text: "Invalid timestamp" }],
    [{ startSeconds: 0, text: "  " }],
    [{ startSeconds: 0, text: "x".repeat(1801) }],
    [...passages, { startSeconds: 60, text: "Duplicate timestamp" }],
  ]) {
    assert.equal((await request("PUT", {
      data: { passages: invalid, reviewedVideoUrl: videoUrl },
    })).status, 400);
  }
  assert.equal(writes, 0);
  assert.deepEqual(approved, { passages, sourceVideoUrl: videoUrl });
});
