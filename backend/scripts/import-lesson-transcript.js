const { readFile } = require("node:fs/promises");
const mongoose = require("mongoose");
const { getMongoUrl } = require("../config/database");
const Lesson = require("../models/SubSection");
const Transcript = require("../models/LessonTranscript");

async function main() {
  const [lessonId, file, ...extra] = process.argv.slice(2);
  if (!file || extra.length || !mongoose.isObjectIdOrHexString(lessonId)) {
    throw new Error("Usage: node scripts/import-lesson-transcript.js <lesson-id> <approved-transcript.json>");
  }
  const passages = JSON.parse(await readFile(file, "utf8"));
  if (!Array.isArray(passages) || !passages.every((item) =>
    Number.isInteger(item?.startSeconds) && typeof item?.text === "string")) {
    throw new Error("Expected an array of passages with integer startSeconds and text.");
  }

  const source = new Transcript({ lessonId, passages });
  await source.validate();
  await mongoose.connect(getMongoUrl());
  if (!await Lesson.exists({ _id: lessonId })) throw new Error("Lesson does not exist.");
  await Transcript.init();
  await Transcript.updateOne({ lessonId }, { $set: { passages: source.passages } }, { upsert: true });
  console.log(`Imported ${source.passages.length} passages.`);
}

main().catch((error) => {
  console.error(error.name === "MongoServerError" ? "Transcript import failed in MongoDB." : error.message);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
