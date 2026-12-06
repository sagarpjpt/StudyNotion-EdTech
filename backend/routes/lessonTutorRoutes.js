const express = require("express");
const { isObjectIdOrHexString } = require("mongoose");
const { auth, isStudent } = require("../middlewares/auth");
const Course = require("../models/Course");
const Section = require("../models/Section");
const SubSection = require("../models/SubSection");
const LessonTranscript = require("../models/LessonTranscript");
const { askLesson, MAX_QUESTION_LENGTH } = require("../services/lessonTutor");

const PATH = "/:courseId/sections/:sectionId/lessons/:lessonId";
const HOUR_MS = 3_600_000;
const MAX_PER_USER = 20;
const MAX_REQUESTS = 200;
const MAX_IN_FLIGHT = 5;

function createLessonTutorRouter({
  course = Course, section = Section, lesson = SubSection, transcript = LessonTranscript,
  generate = askLesson, middleware = [auth, isStudent],
} = {}) {
  const router = express.Router();
  let starts = new Map();
  let windowStart = Date.now();
  let total = 0;
  let inFlight = 0;

  async function authorizeLesson(req, res, next) {
    const { courseId, sectionId, lessonId } = req.params;
    if (![courseId, sectionId, lessonId, req.user.userId].every(isObjectIdOrHexString)) {
      return res.status(400).json({ message: "Invalid lesson reference." });
    }
    const enrolled = await course.exists({
      _id: courseId, status: "Published", studentsEnrolled: req.user.userId, courseContent: sectionId,
    });
    const currentLesson = enrolled && await lesson.findOne({ _id: lessonId }, "videoUrl").lean();
    if (!enrolled || !await section.exists({ _id: sectionId, subSection: lessonId }) || !currentLesson?.videoUrl) {
      return res.status(404).json({ message: "Lesson unavailable." });
    }
    res.locals.transcriptFilter = { lessonId, sourceVideoUrl: currentLesson.videoUrl };
    res.set("Cache-Control", "no-store");
    next();
  }

  router.get(PATH, ...middleware, authorizeLesson, async (req, res) => {
    const ready = Boolean(process.env.OPENAI_API_KEY
      && await transcript.exists(res.locals.transcriptFilter));
    res.json({ ready });
  });

  router.post(PATH, ...middleware, authorizeLesson, async (req, res) => {
    const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
    if (!question || question.length > MAX_QUESTION_LENGTH) {
      return res.status(400).json({ message: "Enter a question of 1 to 500 characters." });
    }
    if (!process.env.OPENAI_API_KEY) {
      return res.status(503).json({ message: "The lesson tutor is unavailable." });
    }
    const source = await transcript.findOne(res.locals.transcriptFilter, "passages").lean();
    if (!source?.passages?.length) {
      return res.status(404).json({ message: "This lesson has no transcript." });
    }

    const now = Date.now();
    if (now - windowStart >= HOUR_MS) {
      starts = new Map();
      windowStart = now;
      total = 0;
    }
    const userId = String(req.user.userId);
    const count = starts.get(userId) || 0;
    const busy = inFlight >= MAX_IN_FLIGHT;
    if (busy || count >= MAX_PER_USER || total >= MAX_REQUESTS) {
      res.set("Retry-After", String(busy ? 5 : Math.ceil((windowStart + HOUR_MS - now) / 1000)));
      return res.status(429).json({ message: "The lesson tutor has reached its request limit. Try again later." });
    }

    starts.set(userId, count + 1);
    total += 1;
    inFlight += 1;
    try {
      res.json(await generate(question, source.passages));
    } catch {
      res.status(502).json({ message: "The lesson tutor could not answer. Please try again." });
    } finally {
      inFlight -= 1;
    }
  });

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    res.status(500).json({ message: "The lesson tutor is unavailable." });
  });

  return router;
}

module.exports = { createLessonTutorRouter };
