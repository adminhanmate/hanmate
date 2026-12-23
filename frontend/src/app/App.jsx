import { lazy, Suspense } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider, useAuth } from '../features/auth/AuthContext'
import { getHomePathForRole } from './routing/roleHome'
import RoleRoute from './routing/RoleRoute'
import SessionRestoreLoader from '../features/auth/components/SessionRestoreLoader'
import './App.css'

// Keep the entry bundle small; load page code only when a route is opened.
const AuthLayout = lazy(() => import('../components/layout/AuthLayout'))
const Landing = lazy(() => import('../pages/landing/Landing'))
const Login = lazy(() => import('../features/auth/pages/LoginPage'))
const Register = lazy(() => import('../features/auth/pages/RegisterPage'))
const ForgotPassword = lazy(() => import('../features/auth/pages/ForgotPasswordPage'))
const ResetPassword = lazy(() => import('../features/auth/pages/ResetPasswordPage'))
const UserPage = lazy(() => import('../pages/user/UserPage'))
const ExamPage = lazy(() => import('../features/exams/pages/ExamPage'))
const ExamListPage = lazy(() => import('../features/exams/pages/ExamListPage'))
const ExamResultsPage = lazy(() => import('../features/exams/pages/ExamResultsPage'))
const UserCourseDetailPage = lazy(() => import('../features/courses/pages/UserCourseDetailPage'))
const CourseManagementPage = lazy(() => import('../features/courses/pages/CourseManagementPage'))
const AllMaterialsPage = lazy(() => import('../features/materials/pages/AllMaterialsPage'))
const ClassManagementPage = lazy(() => import('../features/classes/pages/ClassManagementPage'))
const TeacherPage = lazy(() => import('../pages/teacher/TeacherPage'))
const AdminPage = lazy(() => import('../pages/admin/AdminPage'))
const Unauthorized = lazy(() => import('../pages/errors/Unauthorized'))
const SecurityPage = lazy(() => import('../pages/security/SecurityPage'))

// Trang "/" : đá người dùng tới đúng nơi tùy trạng thái đăng nhập
function HomeRedirect() {
  const { user, loading } = useAuth()

  if (loading) {
    return <SessionRestoreLoader />
  }

  if (user) {
    return <Navigate to={getHomePathForRole(user.role)} replace />
  }

  return <Landing />
}

function AppRoutes() {
  return (
    <Suspense fallback={<SessionRestoreLoader />}>
      <Routes>
        <Route path="/" element={<HomeRedirect />} />
        <Route path="/login" element={<AuthLayout><Login /></AuthLayout>} />
        <Route path="/register" element={<AuthLayout><Register /></AuthLayout>} />
        <Route path="/forgot-password" element={<AuthLayout><ForgotPassword /></AuthLayout>} />
        <Route path="/reset-password" element={<AuthLayout><ResetPassword /></AuthLayout>} />
      <Route
        path="/security"
        element={
          <RoleRoute allowedRoles={['USER', 'TEACHER', 'ADMIN']}>
            <SecurityPage />
          </RoleRoute>
        }
      />
      {/* Tương thích các link cũ */}
      <Route path="/profile" element={<Navigate to="/security" replace />} />

      <Route
        path="/user"
        element={
          <RoleRoute allowedRoles={['USER', 'TEACHER']}>
            <UserPage />
          </RoleRoute>
        }
      />
      <Route
        path="/user/exam"
        element={
          <RoleRoute allowedRoles={['USER']}>
            <ExamListPage />
          </RoleRoute>
        }
      />
      <Route
        path="/user/exams/:examId"
        element={
          <RoleRoute allowedRoles={['USER']}>
            <ExamPage />
          </RoleRoute>
        }
      />
      {/* Trang liệt kê khóa học riêng đã gộp vào tab "Bài học" trong /user;
          giữ redirect để không phá vỡ các link/bookmark cũ trỏ tới đây. */}
      <Route path="/user/courses" element={<Navigate to="/user" replace />} />
      <Route
        path="/user/courses/:courseId"
        element={
          <RoleRoute allowedRoles={['USER', 'TEACHER']}>
            <UserCourseDetailPage />
          </RoleRoute>
        }
      />
      <Route
        path="/user/courses/:courseId/lessons/:lessonId"
        element={
          <RoleRoute allowedRoles={['USER', 'TEACHER']}>
            <UserCourseDetailPage />
          </RoleRoute>
        }
      />
      <Route
        path="/courses/manage"
        element={
          <RoleRoute allowedRoles={['TEACHER', 'ADMIN']}>
            <CourseManagementPage />
          </RoleRoute>
        }
      />
      <Route
        path="/courses/exams/:examId/results"
        element={
          <RoleRoute allowedRoles={['TEACHER', 'ADMIN']}>
            <ExamResultsPage />
          </RoleRoute>
        }
      />
      <Route
        path="/courses/materials"
        element={
          <RoleRoute allowedRoles={['TEACHER', 'ADMIN']}>
            <AllMaterialsPage />
          </RoleRoute>
        }
      />
      <Route
        path="/classes/manage"
        element={
          <RoleRoute allowedRoles={['TEACHER', 'ADMIN']}>
            <ClassManagementPage />
          </RoleRoute>
        }
      />
      <Route
        path="/teacher"
        element={
          <RoleRoute allowedRoles={['TEACHER']}>
            <TeacherPage />
          </RoleRoute>
        }
      />
      <Route
        path="/admin"
        element={
          <RoleRoute allowedRoles={['ADMIN']}>
            <AdminPage />
          </RoleRoute>
        }
      />

        <Route path="/unauthorized" element={<Unauthorized />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <section id="center">
          <AppRoutes />
        </section>
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
