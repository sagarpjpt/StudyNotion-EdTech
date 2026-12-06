const Tag = require("../models/Category");
const Course = require("../models/Course");

const CATALOG_COURSE_FIELDS = "courseName thumbnail price ratingAndReviews instructor";
const CATALOG_INSTRUCTOR_FIELDS = "firstName lastName";
const CATALOG_COURSES = {
  path: "course",
  match: { status: "Published" },
  select: CATALOG_COURSE_FIELDS,
  populate: { path: "instructor", select: CATALOG_INSTRUCTOR_FIELDS },
};

// create category
exports.createCategory = async (req, res) => {
  try {
    // fetch data from req
    const { name, description } = req.body;

    // validation
    if (!name || !description) {
      return res.status(400).json({
        success: false,
        message: "Name and Description are required",
      });
    }

    // create cateogry entry in db
    const category = await Tag.create({ name, description });

    // return response
    return res.status(201).json({
      success: true,
      message: "Category created successfully",
      category,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error" + error.message,
    });
  }
};

// get all category
exports.getAllCategory = async (req, res) => {
  try {
    // fetch all tags from db
    const categories = await Tag.find().select("name description");

    // return response
    return res.status(200).json({
      success: true,
      message: "All Category fetched successfully",
      categories,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

// category page details
exports.categoryPageDetails = async (req, res) => {
  try {
    // fetch categoryId from url params
    const { categoryId } = req.params;

    // get course details based on categoryId
    const categoryDetails = await Tag.findById(categoryId)
      .select("name description course")
      .populate(CATALOG_COURSES)
      .exec();

    // validate categoryDetails
    if (!categoryDetails) {
      return res.status(404).json({
        success: false,
        message: "Category not found",
      });
    }

    // get courses for different categories
    const differentCategory = await Tag.find({ _id: { $ne: categoryId } }) // fetch all categories except current category
      .select("name description course")
      .populate(CATALOG_COURSES)
      .exec();

    // get top selling courses
    const courses = await Course.find({ status: "Published" }) // only fetch published courses
      .sort({ studentsEnrolled: -1 }) // sort by number of students enrolled in descending order
      .limit(10) // limit to top 10 courses
      .select(CATALOG_COURSE_FIELDS)
      .populate("instructor", CATALOG_INSTRUCTOR_FIELDS)
      .exec();

    // return response
    return res.status(200).json({
      success: true,
      message: "Category Page Details fetched successfully",
      data: {
        categoryDetails,
        differentCategory,
        topSellingCourses: courses,
      },
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Internal Server Error: " + error.message,
    });
  }
};
