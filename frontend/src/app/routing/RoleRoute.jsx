import { Navigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import SessionRestoreLoader from '../../features/auth/components/SessionRestoreLoader';

export default function RoleRoute({ allowedRoles, children }) {
  const { user, loading } = useAuth();

  // Trong lúc khôi phục phiên (~1 giây sau khi tải lại trang), chưa biết token
  // còn hạn hay không: chỉ hiện loader, không render trang bảo vệ để tránh
  // các API gọi với accessToken=null rồi lóe thông báo hết phiên giả.
  if (loading) {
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
