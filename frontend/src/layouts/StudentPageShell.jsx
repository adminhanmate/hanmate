import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ArrowLeft } from 'lucide-react';
import DashboardShell from './DashboardShell';
import { buildUserMobileTabs, buildUserNavItems } from '../components/dashboard/dashboard.config';
import { useAuth } from '../features/auth/AuthContext';
import RefreshButton from '../components/common/RefreshButton';
import '../pages/user/UserPage.css';

/**
 * Khung chung cho các trang con của học viên (chi tiết khóa học, đọc bài, làm bài thi)
 * để giống hệt trang /user: cùng header + menu trên máy tính, cùng thanh tab đáy trên điện thoại.
 * activeKey: mục menu đang chọn ('lessons' | 'classes' | 'exam').
 */
export default function StudentPageShell({ activeKey, children }) {
  const { t } = useTranslation();
  const { user } = useAuth();
  const role = user?.role;

  return (
    <div className="user-page">
      <DashboardShell
        brandSubtitle={t('dashboard.user.brandSubtitle')}
        navItems={buildUserNavItems({ t, role, activeKey })}
        mobileTabs={buildUserMobileTabs({ t, role, activeKey })}
        mobileTabsLabel={t('header.menu')}
      >
        {children}
      </DashboardShell>
    </div>
  );
}

/**
 * Thanh đầu trang gọn: chỉ hiện link quay lại và các nút; tiêu đề/mô tả
 * chỉ dành cho trình đọc màn hình để không chiếm chỗ hiển thị.
 * back: { to, label, state? } — link quay lại.
 * onRefresh: nếu có, hiện nút "Làm mới" để tải lại dữ liệu trang (không F5).
 */
export function StudentPageHeader({ back, title, subtitle, onRefresh }) {
  const { t } = useTranslation();
  const { user } = useAuth();

  return (
    <div className="dashboard-header user-dashboard-header page-header-actions-only">
      <div className="sr-only">
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {back && (
        <Link to={back.to} state={back.state} className="user-dashboard-back">
          <ArrowLeft aria-hidden="true" />
          <span>{back.label}</span>
        </Link>
      )}
      <div className="dashboard-header-actions">
        {onRefresh && <RefreshButton onRefresh={onRefresh} />}
        {user?.role && <span className="role-chip">{t(`common.roles.${user.role}`)}</span>}
      </div>
    </div>
  );
}
