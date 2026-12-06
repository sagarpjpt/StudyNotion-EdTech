const { isObjectIdOrHexString } = require("mongoose");
const { instance } = require("../config/razorpay");
const Course = require("../models/Course");
const User = require("../models/User");
const mailSender = require("../utils/mailSender");
const { fulfillCapturedPayment } = require("../services/capturedPayment");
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
    const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!webhookSecret) {
      return res.status(503).json({ success: false, message: "Webhook verification unavailable" });
    }

    const signature = req.headers["x-razorpay-signature"];
    if (!Buffer.isBuffer(req.body) || typeof signature !== "string" || !/^[0-9a-f]{64}$/i.test(signature)) {
      return res.status(400).json({ success: false, message: "Invalid signature" });
    }

    const digest = crypto.createHmac("sha256", webhookSecret).update(req.body).digest();
    if (!crypto.timingSafeEqual(digest, Buffer.from(signature, "hex"))) {
      return res.status(400).json({ success: false, message: "Invalid signature" });
    }

    let body;
    try {
      body = JSON.parse(req.body.toString("utf8"));
    } catch {
      return res.status(400).json({ success: false, message: "Invalid webhook payload" });
    }

    if (body?.event !== "payment.captured") {
      return res.status(200).json({ success: true, message: "Ignored event" });
    }

    const paymentEntity = body.payload?.payment?.entity;
    const notes = paymentEntity?.notes;
    const isId = (value) => typeof value === "string" && /^[0-9a-f]{24}$/i.test(value);
    let courseIds;
    try {
      courseIds = JSON.parse(notes?.courseIds);
    } catch {
      return res.status(400).json({ success: false, message: "Invalid enrollment details" });
    }
    if (!isId(notes?.userId) || !Array.isArray(courseIds) || !courseIds.length || !courseIds.every(isId) ||
        typeof paymentEntity.id !== "string" || !paymentEntity.id ||
        typeof paymentEntity.order_id !== "string" || !paymentEntity.order_id ||
        !Number.isSafeInteger(paymentEntity.amount) || paymentEntity.amount <= 0) {
      return res.status(400).json({ success: false, message: "Invalid enrollment details" });
    }

    const result = await fulfillCapturedPayment({
      razorpayPaymentId: paymentEntity.id,
      razorpayOrderId: paymentEntity.order_id,
      razorpaySignature: signature,
      amount: paymentEntity.amount,
      currency: paymentEntity.currency,
      userId: notes.userId,
      courseIds: [...new Set(courseIds.map((id) => id.toLowerCase()))],
      status: "captured",
    });
    if (!result) {
      return res.status(404).json({ success: false, message: "Student account unavailable" });
    }

    // Notify outside the transaction. A retry can repair membership without sending another email.
    const { user, newCourses } = result;
    if (newCourses.length) {
      await Promise.allSettled([
        Promise.resolve().then(() => mailSender(
          user.email,
          "Payment Successful - StudyNotion",
          paymentSuccess(paymentEntity.amount / 100, paymentEntity.id, paymentEntity.order_id, user.firstName, user.lastName)
        )),
        ...newCourses.map((course) => Promise.resolve().then(() => mailSender(
          user.email,
          "Congratulations! You've been enrolled in a new course",
          courseEnrollmentEmail(course.courseName, user.firstName)
        ))),
      ]);
    }

    return res.status(200).json({ success: true, message: "Payment verified, saved & user enrolled" });
  } catch (error) {
    console.error("Could not fulfill captured payment", { code: error.code, name: error.name });
    return res.status(500).json({ success: false, message: "Could not fulfill captured payment" });
  }
};
