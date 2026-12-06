import { useEffect, useState } from "react";
import ProgressBar from "@ramonak/react-progress-bar";
import { Link } from "react-router-dom";
import { toast } from "react-hot-toast";

import { apiConnector } from "../../../services/apiConnector";
import { courses } from "../../../services/apis";
import { getTotalCourseDuration } from "../../../utils/getTotalCourseDuration";
import Spinner from "../../common/Spinner";
import { getEnrolledCoursePath } from "../../../utils/getEnrolledCoursePath";

export default function EnrolledCourses() {
  const [enrolledCourses, setEnrolledCourses] = useState([]);
  const [loading, setLoading] = useState(true);

  // Fetch Enrolled Courses
  const getEnrolledCourses = async () => {
    try {
      const res = await apiConnector(
        "GET",
        courses.GET_STUDENT_ENROLLED_COURSES
      );

      if (res?.data?.success) {
        setEnrolledCourses(res.data.courses);
      } else {
        toast.error(res?.data?.message || "Failed to fetch enrolled courses");
      }
    } catch (error) {
      console.error(error);
      toast.error(
        error?.response?.data?.message ||
          "Something went wrong while loading courses"
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    getEnrolledCourses();
  }, []);

  // Loading UI
  if (loading) {
    return <Spinner />;
  }

  return (
    <>
      {/* {desktop view} */}
      <div className="hidden md:block">
        <div className="text-3xl text-richblack-50">Enrolled Courses</div>

        {enrolledCourses.length === 0 ? (
          <p className="grid h-[10vh] w-full place-content-center text-richblack-300 text-lg mt-8">
            You haven't enrolled in any course yet.
          </p>
        ) : (
          <div className="my-8 text-richblack-5">
            {/* Heading Row */}
            <div className="flex rounded-t-lg bg-richblack-500">
              <p className="w-[45%] px-5 py-3">Course Name</p>
              <p className="w-1/4 px-2 py-3">Duration</p>
              <p className="flex-1 px-2 py-3">Progress</p>
            </div>

            {enrolledCourses.map((course, i, arr) => {
              const coursePath = getEnrolledCoursePath(course);
              const CourseTitle = coursePath ? Link : "div";

              return (
                <div
                  className={`flex items-center border border-richblack-700 ${
                    i === arr.length - 1 ? "rounded-b-lg" : ""
                  }`}
                  key={course._id}
                >
                  {/* Course Title + Image */}
                  <CourseTitle
                    to={coursePath ?? undefined}
                    className="flex w-[45%] items-center gap-4 px-5 py-3"
                  >
                    <img
                      src={course.thumbnail}
                      alt="course thumbnail"
                      className="h-14 w-14 rounded-lg object-cover"
                    />
                    <div className="flex max-w-xs flex-col gap-2">
                      <p className="font-semibold">{course.courseName}</p>
                      <p className="text-xs text-richblack-300">
                        {course.courseDescription.length > 50
                          ? `${course.courseDescription.slice(0, 50)}...`
                          : course.courseDescription}
                      </p>
                      {!coursePath && (
                        <p className="text-xs text-richblack-300">No lessons available yet.</p>
                      )}
                    </div>
                  </CourseTitle>

                  {/* Duration */}
                  <div className="w-1/4 px-2 py-3">
                    {getTotalCourseDuration(course)}
                  </div>

                  {/* Progress */}
                  <div className="flex w-1/5 flex-col gap-2 px-2 py-3">
                    <p>Progress: {course.progressPercentage}%</p>
                    <ProgressBar
                      completed={course.progressPercentage}
                      height="8px"
                      isLabelVisible={false}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      {/* mobile view */}
      <div className="block md:hidden">
        <div className="flex flex-col gap-6 md:hidden mt-6">
          {enrolledCourses.map((course) => {
            const coursePath = getEnrolledCoursePath(course);

            return (
              <div
                key={course._id}
                className="bg-richblack-800 border border-richblack-700 rounded-xl p-4"
              >
                {/* Thumbnail */}
                <img
                  src={course.thumbnail}
                  alt={course.courseName}
                  className="w-full h-[170px] rounded-lg object-cover"
                />

                {/* Text Section */}
                <div className="mt-3 space-y-1">
                  <p className="text-richblack-5 font-semibold text-lg">
                    {course.courseName}
                  </p>

                  <p className="text-xs text-richblack-300 leading-4">
                    {course.courseDescription.length > 60
                      ? `${course.courseDescription.slice(0, 60)}…`
                      : course.courseDescription}
                  </p>

                  <p className="text-[12px] text-richblack-200 mt-2">
                    Duration: {getTotalCourseDuration(course)}
                  </p>
                </div>

                {/* Divider */}
                <div className="w-full border-t border-richblack-700 my-3" />

                {/* Progress Section */}
                <div className="space-y-2 flex flex-col gap-1">
                  <ProgressBar
                    completed={course.progressPercentage}
                    height="8px"
                    isLabelVisible={false}
                  />
                  <p className="text-xs text-richblack-300">
                    Progress: {course.progressPercentage}%
                  </p>
                </div>
                
                <div className="mt-3">
                  {coursePath ? (
                    <Link
                      to={coursePath}
                      className="inline-block rounded-md bg-yellow-50 px-3 py-2 text-sm font-semibold text-richblack-900"
                    >
                      Start Learning
                    </Link>
                  ) : (
                    <p className="text-xs text-richblack-300">No lessons available yet.</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
