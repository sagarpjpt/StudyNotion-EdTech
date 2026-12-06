const assert = require("node:assert/strict");
const { after, before, test } = require("node:test");
const express = require("express");
const jwt = require("jsonwebtoken");
const { createLessonTutorRouter } = require("../routes/lessonTutorRoutes");
const { askLesson, resolveAnswer, retrievePassages } = require("../services/lessonTutor");

const transcript = [
  { startSeconds: 0, text: "A duplicate payment can occur when a client retries after losing a response." },
  { startSeconds: 12, text: "Reuse the same idempotency key for each retry of the original operation." },
];
const valid = { answer: "Reuse the original key.", citations: [{ id: 2, quote: "Reuse the same idempotency key" }] };
const expected = { answer: valid.answer, citations: [{ startSeconds: 12, quote: valid.citations[0].quote }] };

test("retrieval prioritizes relevant excerpts and selects none for an unrelated question", () => {
  assert.equal(retrievePassages("What idempotency key should I send?", transcript)[0].id, 2);
  assert.deepEqual(retrievePassages("What is photosynthesis?", transcript), []);
});

test("citations use server timestamps and must identify an exact supporting quote", () => {
  const sources = retrievePassages("idempotency key", transcript);
  assert.deepEqual(resolveAnswer(valid, sources), expected);
  for (const citation of [{ id: 1, quote: valid.citations[0].quote }, { id: 2, quote: "A made-up excerpt" }]) {
    assert.deepEqual(resolveAnswer({ ...valid, citations: [citation] }, sources), { answer: null, citations: [] });
  }
});

test("provider requests include relevant text only, with no account identifiers", async () => {
  const answer = await askLesson("idempotency key", transcript, async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/responses");
    const body = JSON.parse(options.body);
    assert.equal(body.store, false);
    assert.deepEqual(JSON.parse(body.input), {
      question: "idempotency key", passages: [{ id: 2, text: transcript[1].text }],
    });
    return {
      ok: true,
      json: async () => ({ status: "completed", output: [{
        type: "message", content: [{ type: "output_text", text: JSON.stringify(valid) }],
      }] }),
    };
  });
  assert.deepEqual(answer, expected);
  assert.deepEqual(await askLesson("photosynthesis", transcript, () => assert.fail("called provider")), {
    answer: null, citations: [],
  });
});

const courseId = "111111111111111111111111";
const sectionId = "222222222222222222222222";
const lessonId = "333333333333333333333333";
const studentId = "444444444444444444444444";
const strangerId = "555555555555555555555555";
const otherLessonId = "666666666666666666666666";
const videoUrl = "https://cdn.example/current-lesson.mp4";
let server;
let origin;
let providerCalls = 0;
let transcriptVideoUrl = videoUrl;
const previousEnv = {};
const config = { JWT_SECRET: "test-only", OPENAI_API_KEY: "test-only" };
const router = createLessonTutorRouter({
  course: { exists: async (filter) => filter._id === courseId && filter.courseContent === sectionId
      && filter.status === "Published" && filter.studentsEnrolled === studentId },
  section: { exists: async (filter) => filter._id === sectionId && filter.subSection === lessonId },
  lesson: {
    findOne: (filter, select) => ({
      lean: async () => filter._id === lessonId && select === "videoUrl" ? { videoUrl } : null,
    }),
  },
  transcript: {
    exists: async (filter) => filter.lessonId === lessonId && filter.sourceVideoUrl === transcriptVideoUrl,
    findOne: (filter) => ({
      lean: async () => filter.lessonId === lessonId && filter.sourceVideoUrl === transcriptVideoUrl
        ? { passages: transcript } : null,
    }),
  },
  generate: async () => {
    providerCalls += 1;
    return expected;
  },
});

before(async () => {
  for (const [key, value] of Object.entries(config)) {
    previousEnv[key] = process.env[key];
    process.env[key] = value;
  }
  const app = express();
  app.use(express.json());
  app.use(router);
  await new Promise((resolve) => { server = app.listen(0, "127.0.0.1", resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  for (const [key, value] of Object.entries(previousEnv)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

function call({ user, role = "Student", lesson = lessonId, question } = {}) {
  const headers = {};
  if (user) headers.Authorization = `Bearer ${jwt.sign({ userId: user, role }, config.JWT_SECRET)}`;
  if (question !== undefined) headers["Content-Type"] = "application/json";
  return fetch(`${origin}/${courseId}/sections/${sectionId}/lessons/${lesson}`, {
    method: question === undefined ? "GET" : "POST",
    headers,
    body: question === undefined ? undefined : JSON.stringify({ question }),
  });
}

test("anonymous, nonstudent, unenrolled, and unrelated-lesson requests cannot call the provider", async () => {
  for (const [options, status] of [
    [{}, 401],
    [{ user: studentId, role: "Instructor" }, 403],
    [{ user: strangerId }, 404],
    [{ user: studentId, lesson: otherLessonId }, 404],
    [{ user: studentId, lesson: "invalid" }, 400],
    [{ user: studentId, question: " ".repeat(501) }, 400],
  ]) {
    const response = await call({ question: "idempotency key", ...options });
    assert.equal(response.status, status);
    await response.json();
  }
  assert.equal(providerCalls, 0);
});

test("a transcript for a replaced recording cannot call the provider", async () => {
  transcriptVideoUrl = "https://cdn.example/old-lesson.mp4";
  assert.deepEqual(await (await call({ user: studentId })).json(), { ready: false });
  const response = await call({ user: studentId, question: "How should I retry?" });
  assert.equal(response.status, 404);
  assert.equal(providerCalls, 0);
  transcriptVideoUrl = videoUrl;
});

test("an enrolled student receives an uncached answer and has a bounded provider quota", async () => {
  const availability = await call({ user: studentId });
  assert.deepEqual(await availability.json(), { ready: true });
  for (let i = 0; i < 20; i += 1) {
    const response = await call({ user: studentId, question: "How should I retry?" });
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.deepEqual(await response.json(), expected);
  }
  const limited = await call({ user: studentId, question: "How should I retry?" });
  assert.equal(limited.status, 429);
  assert.ok(Number(limited.headers.get("retry-after")) > 0);
  assert.equal(providerCalls, 20);
});
