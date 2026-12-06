const { isObjectIdOrHexString } = require("mongoose");
const Course = require("../models/Course");
const Section = require("../models/Section");
const SubSection = require("../models/SubSection");

function lessonUnavailable(res) {
  return res.status(404).json({ success: false, message: "Lesson or section unavailable" });
}

function requireLessonOwnership({ existingLesson }) {
  return async (req, res, next) => {
    const { sectionId, subSectionId } = req.body ?? {};
    const instructorId = req.user.userId;
    const targetId = existingLesson ? subSectionId : sectionId;
    if (!isObjectIdOrHexString(targetId) ||
        (sectionId !== undefined && !isObjectIdOrHexString(sectionId))) {
      return res.status(400).json({ success: false, message: "Invalid lesson or section reference" });
    }

    try {
      const sections = await Section.find(existingLesson ? { subSection: subSectionId } : { _id: sectionId })
        .select("_id")
        .limit(2)
        .lean();

      // Legacy edit requests supply only a lesson ID. Resolve its parent from the database.
      if (sections.length !== 1 ||
          (sectionId && String(sections[0]._id) !== String(sectionId).toLowerCase())) {
        return lessonUnavailable(res);
      }

      const courses = await Course.find({ courseContent: sections[0]._id })
        .select("instructor")
        .limit(2)
        .lean();
      if (courses.length !== 1 || String(courses[0].instructor) !== instructorId) {
        return lessonUnavailable(res);
      }

      if (existingLesson && !await SubSection.exists({ _id: subSectionId })) {
        return lessonUnavailable(res);
      }
    } catch (error) {
      console.error("Error checking lesson ownership:", error);
      return res.status(500).json({ success: false, message: "Could not verify lesson access" });
    }

    return next();
  };
}

exports.requireOwnedLessonSection = requireLessonOwnership({ existingLesson: false });
exports.requireOwnedLesson = requireLessonOwnership({ existingLesson: true });
