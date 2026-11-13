import { Navigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../features/auth/AuthContext';

export default function RoleRoute({ allowedRoles, children }) {
  const { t } = useTranslation();
  const { user, loading } = useAuth();

  if (loading) {
    return <p className="auth-loading">{t('auth.checkingSession')}</p>;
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
