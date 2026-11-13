import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../features/auth/AuthContext';
import DashboardShell from '../../layouts/DashboardShell';
import { TEACHER_DASHBOARD_NAV } from '../../components/dashboard/dashboard.config';
import TeacherDashboardContent from '../../features/dashboard/teacher/TeacherDashboardContent';
import './TeacherPage.css';

export default function TeacherPage() {
  const { t } = useTranslation();
  const { logout } = useAuth();
  const location = useLocation();

  const navItems = TEACHER_DASHBOARD_NAV.map((item) => ({
    ...item,
    label: t(item.labelKey),
    active: location.pathname === item.to,
  }));

  return (
    <div className="teacher-page">
      <DashboardShell
        brandSubtitle={t('dashboard.teacher.brandSubtitle')}
        navItems={navItems}
        onLogout={logout}
      >
        <TeacherDashboardContent />
      </DashboardShell>
    </div>
  );
}
