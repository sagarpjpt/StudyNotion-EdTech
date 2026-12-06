const assert = require("node:assert/strict");
const { test } = require("node:test");
const cloudinary = require("cloudinary").v2;
const SubSection = require("../models/SubSection");
const { updateSubSection } = require("../controllers/SubSection");

const subSectionId = "111111111111111111111111";
const oldUrl = "https://example.test/old.mp4";
const newUrl = "https://example.test/replacement.mp4";
const metadata = { title: "Intro", timeDuration: "02:15", description: "Course introduction" };
const file = { tempFilePath: "/tmp/replacement.mp4" };

async function submit(files) {
  const res = {
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; return this; },
  };
  await updateSubSection({ body: { subSectionId, ...metadata }, files }, res);
  return res;
}

function setup(context, { exists = true, updated = true, uploadResult = { secure_url: newUrl } } = {}) {
  const lookup = context.mock.method(SubSection, "exists", async (filter) => {
    assert.deepEqual(filter, { _id: subSectionId });
    return exists ? { _id: subSectionId } : null;
  });
  const upload = context.mock.method(cloudinary.uploader, "upload", async (path, options) => {
    assert.equal(path, file.tempFilePath);
    assert.equal(options.resource_type, "video");
    assert.equal(options.folder, process.env.COURSE_VIDEO_FOLDER);
    if (uploadResult instanceof Error) throw uploadResult;
    return uploadResult;
  });
  const update = context.mock.method(SubSection, "findByIdAndUpdate", async (id, changes, options) => {
    assert.equal(id, subSectionId);
    assert.deepEqual(options, { new: true });
    return updated ? { _id: id, videoUrl: oldUrl, ...changes } : null;
  });
  return { lookup, upload, update };
}

test("video replacement uses the video uploader and saves the returned secure URL", async (context) => {
  const { upload, update } = setup(context);
  const res = await submit({ videoFile: file });
  assert.equal(res.code, 200);
  assert.deepEqual(res.body.updatedSubSection, { _id: subSectionId, ...metadata, videoUrl: newUrl });
  assert.equal(upload.mock.callCount(), 1);
  assert.deepEqual(update.mock.calls[0].arguments[1], { ...metadata, videoUrl: newUrl });
});

test("metadata-only editing preserves the existing video", async (context) => {
  const { lookup, upload, update } = setup(context);
  const res = await submit();
  assert.equal(res.code, 200);
  assert.equal(res.body.updatedSubSection.videoUrl, oldUrl);
  assert.deepEqual(update.mock.calls[0].arguments[1], metadata);
  assert.equal(lookup.mock.callCount(), 0);
  assert.equal(upload.mock.callCount(), 0);
});

test("a missing lesson does not trigger an upload or write", async (context) => {
  const { upload, update } = setup(context, { exists: false });
  assert.equal((await submit({ videoFile: file })).code, 404);
  assert.equal(upload.mock.callCount(), 0);
  assert.equal(update.mock.callCount(), 0);
});

test("an upload failure leaves the lesson untouched", async (context) => {
  const { update } = setup(context, { uploadResult: new Error("test upload failure") });
  context.mock.method(console, "error", () => {});
  const res = await submit({ videoFile: file });
  assert.equal(res.code, 500);
  assert.equal(update.mock.callCount(), 0);
});

test("a provider response without a URL leaves the lesson untouched", async (context) => {
  const { update } = setup(context, { uploadResult: {} });
  assert.equal((await submit({ videoFile: file })).code, 502);
  assert.equal(update.mock.callCount(), 0);
});

test("an unavailable update target returns 404 instead of empty success", async (context) => {
  setup(context, { updated: false });
  const res = await submit();
  assert.equal(res.code, 404);
  assert.equal(res.body.updatedSubSection, undefined);
});
