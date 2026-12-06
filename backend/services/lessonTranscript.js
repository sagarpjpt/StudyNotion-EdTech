const LessonTranscript = require("../models/LessonTranscript");

function validatePassageInput(passages) {
  if (!Array.isArray(passages) || passages.length < 1 || passages.length > 300 ||
      !passages.every((passage) => Number.isInteger(passage?.startSeconds) && typeof passage?.text === "string")) {
    throw new TypeError("Provide 1–300 passages with integer startSeconds and text.");
  }
}

async function prepareTranscript(lessonId, sourceVideoUrl, passages) {
  validatePassageInput(passages);
  const source = new LessonTranscript({ lessonId, sourceVideoUrl, passages });
  await source.validate();
  return source;
}

module.exports = { prepareTranscript };
