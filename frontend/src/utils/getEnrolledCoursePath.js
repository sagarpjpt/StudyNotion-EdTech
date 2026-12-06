import { generatePath } from "react-router-dom";

const lessonPath = "/view-course/:courseId/section/:sectionId/sub-section/:subSectionId";

export function getEnrolledCoursePath(course) {
  if (!course?._id || !Array.isArray(course.courseContent)) return null;

  for (const section of course.courseContent) {
    if (!section?._id || !Array.isArray(section.subSection)) continue;

    const lesson = section.subSection.find((entry) => entry?._id);
    if (lesson) {
      return generatePath(lessonPath, {
        courseId: course._id,
        sectionId: section._id,
        subSectionId: lesson._id,
      });
    }
  }

  return null;
}
