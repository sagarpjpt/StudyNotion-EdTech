const { isObjectIdOrHexString } = require("mongoose");
const Section = require("../models/Section");
const Course = require("../models/Course");

function sectionUnavailable(res) {
  return res.status(404).json({ success: false, message: "Section unavailable" });
}

async function findOwnedSectionCourse(sectionId, instructorId) {
  const courses = await Course.find({ courseContent: sectionId })
    .select("instructor")
    .limit(2)
    .lean();

  // A section must belong to exactly one course before it can be changed.
  if (courses.length !== 1 || String(courses[0].instructor) !== instructorId) return null;
  return courses[0]._id;
}

exports.createSection = async (req, res) => {
  try {
    const { courseId, sectionName } = req.body ?? {};
    const { userId } = req.user;
    if (!isObjectIdOrHexString(courseId) || typeof sectionName !== "string" || !sectionName.trim()) {
      return res.status(400).json({
        success: false,
        message: "A valid course ID and section name are required",
      });
    }

    const ownedCourse = { _id: courseId, instructor: userId };
    if (!await Course.exists(ownedCourse)) {
      return res.status(404).json({ success: false, message: "Course unavailable" });
    }

    const newSection = await Section.create({ sectionName: sectionName.trim() });
    const courseDetails = await Course.findOneAndUpdate(
      ownedCourse,
      { $push: { courseContent: newSection._id } },
      { new: true }
    ).populate({
      path: "courseContent",
      populate: { path: "subSection" },
    });

    if (!courseDetails) {
      await Section.deleteOne({ _id: newSection._id });
      return res.status(404).json({ success: false, message: "Course unavailable" });
    }

    return res.status(201).json({
      success: true,
      message: "Section created successfully",
      courseDetails,
    });
  } catch (error) {
    console.error("Error in createSection:", error);
    return res.status(500).json({ success: false, message: "Could not create section" });
  }
};

exports.updateSection = async (req, res) => {
  try {
    const { sectionId, sectionName } = req.body ?? {};
    if (!isObjectIdOrHexString(sectionId) || typeof sectionName !== "string" || !sectionName.trim()) {
      return res.status(400).json({
        success: false,
        message: "A valid section ID and section name are required",
      });
    }

    const ownedCourseId = await findOwnedSectionCourse(sectionId, req.user.userId);
    if (!ownedCourseId) return sectionUnavailable(res);

    const updatedSection = await Section.findByIdAndUpdate(
      sectionId,
      { sectionName: sectionName.trim() },
      { new: true }
    );
    if (!updatedSection) return sectionUnavailable(res);

    return res.status(200).json({
      success: true,
      message: "Section updated successfully",
      updatedSection,
    });
  } catch (error) {
    console.error("Error in updateSection:", error);
    return res.status(500).json({ success: false, message: "Could not update section" });
  }
};

exports.deleteSection = async (req, res) => {
  try {
    const { sectionId } = req.body ?? {};
    if (!isObjectIdOrHexString(sectionId)) {
      return res.status(400).json({ success: false, message: "A valid section ID is required" });
    }

    const { userId } = req.user;
    const ownedCourseId = await findOwnedSectionCourse(sectionId, userId);
    if (!ownedCourseId) return sectionUnavailable(res);

    const result = await Course.updateOne(
      { _id: ownedCourseId, instructor: userId, courseContent: sectionId },
      { $pull: { courseContent: sectionId } }
    );
    if (!result.modifiedCount) return sectionUnavailable(res);

    await Section.deleteOne({ _id: sectionId });

    return res.status(200).json({
      success: true,
      message: "Section deleted successfully",
    });
  } catch (error) {
    console.error("Error in deleteSection:", error);
    return res.status(500).json({ success: false, message: "Could not delete section" });
  }
};
