import assert from "node:assert/strict";
import { test } from "node:test";
import { getEnrolledCoursePath } from "../src/utils/getEnrolledCoursePath.js";
import { getTotalCourseDuration } from "../src/utils/getTotalCourseDuration.js";

test("every enrolled course opens its own first lesson regardless of list position", () => {
  const courses = ["go", "react", "mongodb"].map((name) => ({
    _id: name,
    courseContent: [{
      _id: `${name}-intro`,
      subSection: [{ _id: `${name}-basics` }, { _id: `${name}-advanced` }],
    }],
  }));

  assert.deepEqual(courses.map(getEnrolledCoursePath), [
    "/view-course/go/section/go-intro/sub-section/go-basics",
    "/view-course/react/section/react-intro/sub-section/react-basics",
    "/view-course/mongodb/section/mongodb-intro/sub-section/mongodb-basics",
  ]);
});

test("empty and missing entries are skipped before the first launchable lesson", () => {
  const course = {
    _id: "course",
    courseContent: [
      null,
      { _id: "empty", subSection: [] },
      { _id: "draft" },
      { _id: "published", subSection: [null, {}, { _id: "lesson", timeDuration: "1:45" }] },
    ],
  };

  assert.equal(getEnrolledCoursePath(course), "/view-course/course/section/published/sub-section/lesson");
  assert.equal(getTotalCourseDuration(course), "1 min 45 sec");
});

test("courses without a valid course, section and lesson ID have no launch link", () => {
  for (const course of [
    null,
    { _id: "course" },
    { _id: "course", courseContent: [] },
    { _id: "course", courseContent: [{ subSection: [{ _id: "lesson" }] }] },
    { _id: "course", courseContent: [{ _id: "section", subSection: [{ title: "Draft" }] }] },
  ]) {
    assert.equal(getEnrolledCoursePath(course), null);
    assert.equal(getTotalCourseDuration(course), "0 sec");
  }
});
