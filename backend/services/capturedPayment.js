const crypto = require("node:crypto");
const { connection } = require("mongoose");
const Course = require("../models/Course");
const Payment = require("../models/Payment");
const User = require("../models/User");

async function fulfillCapturedPayment(payment) {
  return connection.transaction(async (session) => {
    const { userId, courseIds, razorpayPaymentId } = payment;
    const user = await User.findById(userId).select("email firstName lastName courses").session(session);
    if (!user) return null;

    const courses = await Course.find({ _id: { $in: courseIds } })
      .select("courseName")
      .session(session);
    if (courses.length !== courseIds.length) {
      throw new Error("Captured payment references a missing course");
    }

    // Existing payment records keep their original MongoDB IDs.
    const existing = await Payment.exists({ razorpayPaymentId }).session(session);
    if (!existing) {
      // A stable _id uses MongoDB's built-in unique index, including on retries.
      const _id = crypto.createHash("sha256").update(`razorpay:${razorpayPaymentId}`)
        .digest("hex").slice(0, 24);
      await Payment.updateOne(
        { _id, razorpayPaymentId },
        { $setOnInsert: payment },
        { upsert: true, session }
      );
    }

    const newCourseIds = courseIds.filter((courseId) => !user.courses.some((id) => String(id) === courseId));
    if (newCourseIds.length) {
      await User.updateOne(
        { _id: userId },
        { $addToSet: { courses: { $each: newCourseIds } } },
        { session }
      );
    }
    await Course.updateMany(
      { _id: { $in: courseIds }, studentsEnrolled: { $ne: userId } },
      { $addToSet: { studentsEnrolled: userId } },
      { session }
    );

    const newCourses = courses.filter((course) => newCourseIds.includes(String(course._id)));
    return { user, newCourses };
  });
}

module.exports = { fulfillCapturedPayment };
