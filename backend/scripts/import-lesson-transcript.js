const { readFile } = require("node:fs/promises");
const mongoose = require("mongoose");
const { getMongoUrl } = require("../config/database");
const Lesson = require("../models/SubSection");
const Transcript = require("../models/LessonTranscript");
const { prepareTranscript } = require("../services/lessonTranscript");

async function main() {
  const [lessonId, file, ...extra] = process.argv.slice(2);
  if (!file || extra.length || !mongoose.isObjectIdOrHexString(lessonId)) {
    throw new Error("Usage: node scripts/import-lesson-transcript.js <lesson-id> <approved-transcript.json>");
  }
  const passages = JSON.parse(await readFile(file, "utf8"));
  const source = await prepareTranscript(lessonId, passages);
  await mongoose.connect(getMongoUrl());
  if (!await Lesson.exists({ _id: lessonId })) throw new Error("Lesson does not exist.");
  await Transcript.init();
  await Transcript.updateOne({ lessonId }, { $set: { passages: source.passages }, $unset: { approvedBy: "" } }, { upsert: true });
  console.log(`Imported ${source.passages.length} passages.`);
}

main().catch((error) => {
  console.error(error.name === "MongoServerError" ? "Transcript import failed in MongoDB." : error.message);
  process.exitCode = 1;
}).finally(() => mongoose.disconnect());
