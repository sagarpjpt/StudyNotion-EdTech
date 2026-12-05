const express = require("express");
const router = express.Router();

const { capturePayment } = require("../controllers/Payments");
const { auth, isStudent } = require("../middlewares/auth");

router.post("/capturepayment", auth, isStudent, capturePayment);

module.exports = router;
