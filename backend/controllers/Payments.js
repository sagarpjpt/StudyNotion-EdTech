const { isObjectIdOrHexString } = require("mongoose");
const { instance } = require("../config/razorpay");
const Course = require("../models/Course");
const User = require("../models/User");
const mailSender = require("../utils/mailSender");
const Payment = require("../models/Payment");
const {
  courseEnrollmentEmail,
} = require("../mail/templates/courseEnrollmentEmail");
const crypto = require("crypto");
const { paymentSuccess } = require("../mail/templates/paymentSuccess");

exports.capturePayment = async (req, res) => {
  try {
    const { userId } = req.user;
    const { courseId, courseIds } = req.body ?? {};
    const selected = Array.isArray(courseIds) && courseIds.length > 0
      ? courseIds
      : [courseId];

    if (!isObjectIdOrHexString(userId)) {
      return res.status(401).json({ success: false, message: "Invalid student session" });
    }

    if (!selected.every(isObjectIdOrHexString)) {
      return res.status(400).json({ success: false, message: "Select valid courses to purchase" });
    }
    const selectedIds = [...new Set(selected.map((id) => id.toLowerCase()))];

    const user = await User.findById(userId).select("accountType courses");
    if (user?.accountType !== "Student") {
      return res.status(403).json({ success: false, message: "Student account required" });
    }

    const courses = await Course.find({ _id: { $in: selectedIds }, status: "Published" })
      .select("courseName price thumbnail studentsEnrolled");
    if (courses.length !== selectedIds.length) {
      return res.status(404).json({ success: false, message: "One or more courses are unavailable" });
    }

    // Check both enrollment records to avoid charging a student again if they differ.
    const existingCourses = new Set(user.courses.map(String));
    const notEnrolledCourses = courses.filter((course) =>
      !existingCourses.has(String(course._id)) &&
      !course.studentsEnrolled.some((studentId) => String(studentId) === String(user._id))
    );
    if (notEnrolledCourses.length === 0) {
      return res.status(400).json({
        success: false,
        message: "User already enrolled in all selected courses",
      });
    }

    // compute total amount (INR paise)
    const totalAmount = notEnrolledCourses.reduce(
      (sum, c) => sum + Math.round(c.price * 100),
      0
    );

    if (!Number.isSafeInteger(totalAmount) || totalAmount < 100 ||
        notEnrolledCourses.some(({ price }) => !Number.isFinite(price) || price < 0)) {
      return res.status(400).json({ success: false, message: "Invalid course pricing for checkout" });
    }

    const options = {
      amount: totalAmount,
      currency: "INR",
      receipt: crypto.randomUUID(),
      notes: {
        userId: String(user._id),
        // store course ids as JSON string
        courseIds: JSON.stringify(
          notEnrolledCourses.map((c) => c._id.toString())
        ),
      },
    };

    const order = await instance.orders.create(options);

    return res.status(200).json({
      success: true,
      message: "Order created successfully",
      orderId: order.id,
      amount: order.amount,
      currency: order.currency,
      // optionally return course summary to frontend
      courses: notEnrolledCourses.map((c) => ({
        _id: c._id,
        courseName: c.courseName,
        price: c.price,
        thumbnail: c.thumbnail,
      })),
    });
  } catch (error) {
    console.error("Unable to create checkout order", { code: error.code, status: error.statusCode });
    return res.status(500).json({
      success: false,
      message: "Could not start checkout. Please try again.",
    });
  }
};

exports.verifySignature = async (req, res) => {
  try {
    console.log("RAW BODY:", req.body);
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    const signature = req.headers["x-razorpay-signature"];

    const digest = crypto
      .createHmac("sha256", webhookSecret)
      .update(req.body) //raw buffer
      .digest("hex");

    if (digest !== signature) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid signature" });
    }

    // Convert raw buffer to JSON
    const body = JSON.parse(req.body.toString("utf8"));
    console.log("EVENT RECEIVED:", body.event);

    const event = body.event;
    if (event !== "payment.captured") {
      return res
        .status(200)
        .json({ success: true, message: `Ignored event: ${event}` });
    }

    // Extract payment entity
    const paymentEntity = body.payload.payment.entity;

    const notes = paymentEntity.notes || {};
    const userId = notes.userId;
    const courseIds = JSON.parse(notes.courseIds || "[]");

    const user = await User.findById(userId);
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "User not found" });

    // SAVE PAYMENT RECORD IN DB
    const paymentRecord = await Payment.create({
      razorpayPaymentId: paymentEntity.id,
      razorpayOrderId: paymentEntity.order_id,
      razorpaySignature: signature,
      amount: paymentEntity.amount,
      currency: paymentEntity.currency,
      userId: userId,
      courseIds: courseIds,
      status: paymentEntity.status || "captured",
    });

    console.log("Payment Saved:", paymentRecord);

    // sending payment success email
    await mailSender(
      user.email,
      "Payment Successful - StudyNotion",
      paymentSuccess(
        paymentEntity.amount / 100, // convert paise to rs
        paymentEntity.id, // paymentId
        paymentEntity.order_id, // orderId
        user.firstName,
        user.lastName
      )
    );

    // Enroll user in each course
    for (const cId of courseIds) {
      if (!user.courses.includes(cId)) {
        user.courses.push(cId);
      }

      const course = await Course.findById(cId);
      if (course && !course.studentsEnrolled.includes(userId)) {
        course.studentsEnrolled.push(userId);
        await course.save();

        const emailResponse = await mailSender(
          user.email,
          "Congratulations! You've been enrolled in a new course",
          courseEnrollmentEmail(course.courseName, user.firstName)
        );
      }
    }

    await user.save();

    return res.status(200).json({
      success: true,
      message: "Payment verified, saved & user enrolled",
    });
  } catch (error) {
    console.error("Webhook error:", error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error: " + error.message,
    });
  }
};
