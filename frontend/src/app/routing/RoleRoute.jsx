import { Navigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import SessionRestoreLoader from '../../features/auth/components/SessionRestoreLoader';

export default function RoleRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();

  // On a reload, show the existing app frame from the session identity snapshot
  // while the server validates the refresh cookie. Protected API calls still wait
  // until AuthProvider supplies a fresh access token.
  if (loading && !user) {
    return <SessionRestoreLoader />;
  }

  // Chưa đăng nhập -> đá về trang login
  if (!user) {
    return <Navigate to="/login" replace />;
  }

  // Đã đăng nhập nhưng sai role -> đá về trang "không có quyền"
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/unauthorized" replace />;
  }

  return children;
}
