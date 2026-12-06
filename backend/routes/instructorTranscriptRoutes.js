const express = require("express");
const { isObjectIdOrHexString } = require("mongoose");
const { auth, isInstructor } = require("../middlewares/auth");
const Course = require("../models/Course");
const Section = require("../models/Section");
const SubSection = require("../models/SubSection");
const LessonTranscript = require("../models/LessonTranscript");
const { prepareTranscript } = require("../services/lessonTranscript");

const PATH = "/:courseId/sections/:sectionId/lessons/:lessonId";

function createInstructorTranscriptRouter() {
  const router = express.Router();

  async function requireOwnedLesson(req, res, next) {
    res.set("Cache-Control", "private, no-store");
    const { courseId, sectionId, lessonId } = req.params;
    const instructor = req.user.userId;
    if (![courseId, sectionId, lessonId, instructor].every(isObjectIdOrHexString)) {
      return res.status(400).json({ message: "Invalid lesson reference." });
    }

    if (!await Course.exists({ _id: courseId, instructor, courseContent: sectionId }) ||
        !await Section.exists({ _id: sectionId, subSection: lessonId })) {
      return res.status(404).json({ message: "Lesson unavailable." });
    }
    const lesson = await SubSection.findOne({ _id: lessonId }, "videoUrl").lean();
    if (!lesson?.videoUrl) return res.status(404).json({ message: "Lesson unavailable." });
    res.locals.videoUrl = lesson.videoUrl;
    return next();
  }

  router.get(PATH, auth, isInstructor, requireOwnedLesson, async (req, res) => {
    const transcript = await LessonTranscript.findOne(
      { lessonId: req.params.lessonId }, "passages sourceVideoUrl"
    ).lean();
    res.json({
      passages: transcript?.passages ?? [],
      approvedForCurrentVideo: Boolean(transcript?.sourceVideoUrl === res.locals.videoUrl),
    });
  });

  router.put(PATH, auth, isInstructor, requireOwnedLesson, async (req, res) => {
    const { lessonId } = req.params;
    if (typeof req.body?.reviewedVideoUrl !== "string" || !req.body.reviewedVideoUrl) {
      return res.status(400).json({ message: "Reload the course before approving this transcript." });
    }
    if (req.body.reviewedVideoUrl !== res.locals.videoUrl) {
      return res.status(409).json({
        message: "The lesson video changed. Copy your draft, reload the course, and review the new recording before approving.",
      });
    }
    let source;
    try {
      source = await prepareTranscript(lessonId, res.locals.videoUrl, req.body?.passages);
    } catch (error) {
      if (!(error instanceof TypeError) && error.name !== "ValidationError") throw error;
      return res.status(400).json({
        message: "Use 1–300 non-empty passages of at most 1,800 characters, with increasing whole-second timestamps.",
      });
    }

    await LessonTranscript.init();
    await LessonTranscript.updateOne(
      { lessonId },
      { $set: {
        passages: source.passages,
        sourceVideoUrl: source.sourceVideoUrl,
        approvedBy: req.user.userId,
      } },
      { upsert: true }
    );
    res.json({ passages: source.passages, approvedForCurrentVideo: true });
  });

  router.delete(PATH, auth, isInstructor, requireOwnedLesson, async (req, res) => {
    await LessonTranscript.deleteOne({ lessonId: req.params.lessonId });
    res.status(204).end();
  });

  router.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    res.status(500).json({ message: "The transcript could not be saved or loaded." });
  });

  return router;
}

module.exports = { createInstructorTranscriptRouter };
