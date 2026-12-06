const { isObjectIdOrHexString } = require("mongoose");
const Course = require("../models/Course");
const SubSection = require("../models/SubSection");
const Section = require("../models/Section");
const { uploadVideoToCloudinary } = require("../utils/videoUploader");
require("dotenv").config();
const CourseProgress = require("../models/CourseProgress");

// create subsection

exports.createSubSection = async (req, res) => {
  try {
    // fetch data from req
    const { sectionId, title, timeDuration, description } = req.body;

    // fetch video file from req
    const videoFile = req.files.videoFile;

    console.log("Req Body:", req.body);
    console.log("Video File:", videoFile);

    // validation
    if (!sectionId || !title || !timeDuration || !description || !videoFile) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    // upload video to cloudinary
    const uploadedVideo = await uploadVideoToCloudinary(
      videoFile,
      process.env.COURSE_VIDEO_FOLDER
    );

    // create subsection
    const newSubSection = await SubSection.create({
      title,
      timeDuration,
      description,
      videoUrl: uploadedVideo.url,
    });

    // update section with new subsection
    const updatedSection = await Section.findByIdAndUpdate(
      sectionId,
      { $push: { subSection: newSubSection._id } },
      { new: true }
    ).populate("subSection");

    // return response
    return res.status(201).json({
      success: true,
      message: "SubSection created successfully",
      updatedSection,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error: " + error.message,
    });
  }
};

// delete subsection
exports.deleteSubSection = async (req, res) => {
  try {
    // fetch data from req
    const { subSectionId, sectionId } = req.body;

    // validation
    if (!subSectionId || !sectionId) {
      return res.status(400).json({
        success: false,
        message: "SubSection ID and Section ID are required",
      });
    }

    // delete subsection
    await SubSection.findByIdAndDelete(subSectionId);

    // update section to remove deleted subsection
    const updatedSection = await Section.findByIdAndUpdate(
      sectionId,
      { $pull: { subSection: subSectionId } },
      { new: true }
    ).populate("subSection");

    // return response
    return res.status(200).json({
      success: true,
      message: "SubSection deleted successfully",
      updatedSection,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error: " + error.message,
    });
  }
};

// update subsection
exports.updateSubSection = async (req, res) => {
  try {
    const { subSectionId, title, timeDuration, description } = req.body ?? {};
    const videoFile = req.files?.videoFile;

    if (!subSectionId || !title || !timeDuration || !description) {
      return res.status(400).json({
        success: false,
        message: "All fields are required",
      });
    }

    const changes = { title, timeDuration, description };
    if (videoFile) {
      if (!videoFile.tempFilePath) {
        return res.status(400).json({ success: false, message: "Select one video file" });
      }
      if (!await SubSection.exists({ _id: subSectionId })) {
        return res.status(404).json({ success: false, message: "Lesson not found" });
      }

      const uploadedVideo = await uploadVideoToCloudinary(videoFile, process.env.COURSE_VIDEO_FOLDER);
      if (!uploadedVideo.url) {
        return res.status(502).json({ success: false, message: "Could not upload replacement video" });
      }
      changes.videoUrl = uploadedVideo.url;
    }

    const updatedSubSection = await SubSection.findByIdAndUpdate(subSectionId, changes, { new: true });
    if (!updatedSubSection) {
      return res.status(404).json({ success: false, message: "Lesson not found" });
    }

    // return response
    return res.status(200).json({
      success: true,
      message: "SubSection updated successfully",
      updatedSubSection,
    });
  } catch (error) {
    console.error("Error updating lesson:", error);
    return res.status(500).json({ success: false, message: "Could not update lesson" });
  }
};

// mark lec completed
exports.markLectureCompleted = async (req, res) => {
  try {
    const { courseId, lectureId } = req.body ?? {};
    const userId = req.user.userId;

    if (![courseId, lectureId, userId].every(isObjectIdOrHexString)) {
      return res.status(400).json({ success: false, message: "Invalid course or lesson reference" });
    }

    const course = await Course.findOne({
      _id: courseId,
      status: "Published",
      studentsEnrolled: userId,
    }).select("courseContent").lean();

    if (!course || !await Section.exists({ _id: { $in: course.courseContent }, subSection: lectureId }) ||
        !await SubSection.exists({ _id: lectureId })) {
      return res.status(404).json({ success: false, message: "Lesson unavailable" });
    }

    let progress = await CourseProgress.findOne({ userId, courseId });

    if (!progress) {
      progress = await CourseProgress.create({
        userId,
        courseId,
        completedVideos: [lectureId],
      });
      return res.json({ success: true, message: "Lecture marked completed" });
    }

    if (!progress.completedVideos.includes(lectureId)) {
      progress.completedVideos.push(lectureId);
      await progress.save();
    }

    return res.json({
      success: true,
      message: "Lecture marked completed",
      completedVideos: progress.completedVideos,
    });
  } catch (error) {
    console.error("Could not record lesson completion", error);
    return res.status(500).json({ success: false, message: "Could not record lesson completion" });
  }
};
