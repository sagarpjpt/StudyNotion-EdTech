const { isObjectIdOrHexString } = require("mongoose");
const Course = require("../models/Course");
const User = require("../models/User");
const RatingAndReview = require("../models/RatingAndReview");

// createRatingAndReview
exports.createRatingAndReview = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { courseId, rating, review } = req.body ?? {};
    if (!isObjectIdOrHexString(userId)) {
      return res.status(401).json({ success: false, message: "Invalid student session" });
    }
    if (!isObjectIdOrHexString(courseId) || typeof review !== "string" || !review.trim()) {
      return res.status(400).json({ success: false, message: "A valid course and a review are required" });
    }

    const parsedRating = typeof rating === "string" && rating.trim() ? Number(rating) : rating;
    if (!Number.isFinite(parsedRating) || parsedRating < 0 || parsedRating > 5) {
      return res.status(400).json({ success: false, message: "Rating must be a number between 0 and 5" });
    }

    if (!await User.exists({ _id: userId, accountType: "Student" })) {
      return res.status(403).json({ success: false, message: "Student account required" });
    }

    const enrollment = await Course.exists({
      _id: courseId,
      status: "Published",
      studentsEnrolled: userId,
    });
    if (!enrollment) {
      return res.status(404).json({ success: false, message: "Course unavailable for review" });
    }

    // check if user has already given review for the course
    const existingReview = await RatingAndReview.findOne({
      user: userId,
      course: courseId
    });
    if (existingReview) {
      return res.status(400).json({
        success: false,
        message: "User has already given review for this course"
      });
    }

    // create rating and review entry in db
    const newRatingAndReview = await RatingAndReview.create({
      user: userId,
      rating: parsedRating,
      review: review.trim(),
      course: courseId
    });

    // push ratingAndReview to course schema
    await Course.findByIdAndUpdate(
      courseId,
      { $push: { ratingAndReviews: newRatingAndReview._id } },
      { new: true }
    );

    return res.status(201).json({
      success: true,
      message: "Rating and Review added successfully",
      data: newRatingAndReview
    });
  } catch (error) {
    console.error("Error in createRatingAndReview:", error);
    return res.status(500).json({
      success: false,
      message: "Could not submit the review"
    });
  }
};


// getAverageRating
exports.getAverageRating = async (req, res) => {
    try {
        // fetch courseId from req body
        const {courseId} = req.params;

        // valid courseId
        const course = await Course.findById(courseId).populate("ratingAndReviews");
        if(!course){
            return res.status(404).json({
                success: false,
                message: "Course not found"
            });
        }

        // calculate average rating
        const ratings = course.ratingAndReviews;
        if(ratings.length === 0){
            return res.status(200).json({
                success: true,
                averageRating: 0
            });
        }
        const totalRating = ratings.reduce((acc, curr) => acc + curr.rating, 0);
        const averageRating = totalRating / ratings.length;

        // return response
        return res.status(200).json({
            success: true,
            averageRating: averageRating
        });
    } catch (error) {
        console.error("Error in getAverageRating:", error);
        return res.status(500).json({
            success: false,
            message: "Internal Server Error: " + error.message
        });
    }
};

// getAllRatingsAndReviews
exports.getAllRatingsAndReviews = async (req, res) => {
    
    try {
        // extract all ratings and reviews from db
        const ratingsAndReviews = await RatingAndReview.find().sort({rating: "desc"})
            .populate("user", "firstName")
            .populate("course", "courseName");

        // return response
        return res.status(200).json({
            success: true,
            message: "Ratings and Reviews fetched successfully",
            data: ratingsAndReviews
        });
    } catch (error) {
        console.error("Error in getAllRatingsAndReviews:", error);
        return res.status(500).json({
            success: false,
            message: "Internal Server Error: " + error.message
        });
    }
};

// getAllRatingsAndReviewsByCourseId
exports.getAllRatingsAndReviewsByCourseId = async (req, res) => {
    try {
        // fetch courseId from req params
        const {courseId} = req.params;

        // valid courseId
        const course = await Course.findById(courseId);
        if(!course){
            return res.status(404).json({
                success: false,
                message: "Course not found"
            });
        }

        // extract all ratings and reviews for the course from db
        const ratingsAndReviews = await RatingAndReview.find({course: courseId})
            .populate("user", "name") // populate user name only
            .populate("course", "courseName"); // populate course name only

        // return response
        return res.status(200).json({
            success: true,
            message: "Ratings and Reviews fetched successfully",
            data: ratingsAndReviews
        });
    } catch (error) {
        console.error("Error in getAllRatingsAndReviewsByCourseId:", error);
        return res.status(500).json({
            success: false,
            message: "Internal Server Error: " + error.message
        });
    }
};
