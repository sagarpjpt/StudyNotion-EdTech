const mongoose = require("mongoose");

const passageSchema = new mongoose.Schema({
  startSeconds: { type: Number, required: true, min: 0, validate: Number.isInteger },
  text: { type: String, required: true, trim: true, maxlength: 1800 },
}, { _id: false });

const schema = new mongoose.Schema({
  lessonId: {
    type: mongoose.Schema.Types.ObjectId, ref: "SubSection", required: true, unique: true,
  },
  approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  sourceVideoUrl: { type: String, required: true, trim: true },
  passages: {
    type: [passageSchema],
    required: true,
    validate: (passages) => passages.length > 0 && passages.length <= 300
      && passages.every((passage, i) => i === 0 || passage.startSeconds > passages[i - 1].startSeconds),
  },
}, { timestamps: true });

module.exports = mongoose.model("LessonTranscript", schema);
