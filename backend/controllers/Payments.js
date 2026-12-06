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
    // Accept either courseId (string) OR courseIds (array)
    let { courseId, courseIds, userId } = req.body;

    // console.log("REQ BODY:", req.body);

    if (!userId) {
      return res
        .status(400)
        .json({ success: false, message: "userId is required" });
    }

    // normalize to array
    let coursesArray = [];
    if (courseIds && Array.isArray(courseIds) && courseIds.length > 0) {
      coursesArray = courseIds;
    } else if (courseId) {
      coursesArray = [courseId];
    } else {
      return res
        .status(400)
        .json({ success: false, message: "courseId or courseIds required" });
    }

    // fetch courses and compute total
    const courses = await Course.find({ _id: { $in: coursesArray } });
    if (!courses || courses.length === 0) {
      return res
        .status(404)
        .json({ success: false, message: "No valid courses found" });
    }

    // check for any missing ids
    const foundIds = courses.map((c) => c._id.toString());
    const missing = coursesArray.filter((id) => !foundIds.includes(id));
    if (missing.length) {
      return res.status(404).json({
        success: false,
        message: `Courses not found: ${missing.join(",")}`,
      });
    }

    // validate user
    const user = await User.findById(userId);
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    // filter out courses user already enrolled in
    const notEnrolledCourses = courses.filter(
      (c) => !user.courses.includes(c._id.toString())
    );
    if (notEnrolledCourses.length === 0) {
      return res.status(400).json({
        success: false,
        message: "User already enrolled in all selected courses",
      });
    }

    // compute total amount (INR paise)
    const totalAmount = notEnrolledCourses.reduce(
      (sum, c) => sum + c.price * 100,
      0
    );

    const options = {
      amount: totalAmount,
      currency: "INR",
      receipt: `receipt_order_${Math.floor(Math.random() * 1000000)}`,
      notes: {
        userId: userId,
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
    console.error(error);
    return res.status(500).json({
      success: false,
      message: "Internal Server Error: " + error.message,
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
