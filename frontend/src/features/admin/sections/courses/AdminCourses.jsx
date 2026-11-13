import CourseManagementPage from '../../../courses/pages/CourseManagementPage';

export default function AdminCourses() {
  return (
    <section className="admin-main-module admin-course-module">
      <CourseManagementPage embedded />
    </section>
  );
}
