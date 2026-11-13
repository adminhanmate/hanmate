import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { AuthProvider, useAuth } from '../features/auth/AuthContext'
import { getHomePathForRole } from './routing/roleHome'
import RoleRoute from './routing/RoleRoute'
import AuthLayout from '../components/layout/AuthLayout'
import Landing from '../pages/landing/Landing'
import Login from '../features/auth/pages/LoginPage'
import Register from '../features/auth/pages/RegisterPage'
import ForgotPassword from '../features/auth/pages/ForgotPasswordPage'
import ResetPassword from '../features/auth/pages/ResetPasswordPage'
import UserPage from '../pages/user/UserPage'
import UserPreviewPage from '../pages/user/UserPreviewPage'
import ExamPage from '../features/exams/pages/ExamPage'
import UserCourseDetailPage from '../features/courses/pages/UserCourseDetailPage'
import UserLessonReadPage from '../features/lessons/pages/UserLessonReadPage'
import CourseManagementPage from '../features/courses/pages/CourseManagementPage'
import AllMaterialsPage from '../features/materials/pages/AllMaterialsPage'
import TeacherPage from '../pages/teacher/TeacherPage'
import AdminPage from '../pages/admin/AdminPage'
import Unauthorized from '../pages/errors/Unauthorized'
import SecurityPage from '../pages/security/SecurityPage'
import './App.css'

// Trang "/" : đá người dùng tới đúng nơi tùy trạng thái đăng nhập
function HomeRedirect() {
  const { t } = useTranslation()
  const { user, loading } = useAuth()

  if (loading) {
    return <p className="auth-loading">{t('auth.checkingSession')}</p>
  }

  if (user) {
    return <Navigate to={getHomePathForRole(user.role)} replace />
  }

  return <Landing />
}

function AppRoutes() {
  return (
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
        path="/preview/user"
        element={
          <RoleRoute allowedRoles={['TEACHER', 'ADMIN']}>
            <UserPreviewPage />
          </RoleRoute>
        }
      />
      <Route
        path="/user/exam"
        element={
          <RoleRoute allowedRoles={['USER', 'TEACHER']}>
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
            <UserLessonReadPage />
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
        path="/courses/materials"
        element={
          <RoleRoute allowedRoles={['TEACHER', 'ADMIN']}>
            <AllMaterialsPage />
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
