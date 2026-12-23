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
 * Thanh công cụ đầu trang của học viên: một hàng gồm link quay lại (trái),
 * phần thêm `children` (vd ô tìm kiếm) và nút "Làm mới" (phải). Tiêu đề/mô tả
 * chỉ dành cho trình đọc màn hình để không chiếm chỗ hiển thị.
 * back: { to, label, state? } — link quay lại.
 */
export function StudentPageHeader({ back, title, subtitle, onRefresh, className = '', children }) {
  return (
    <div className={`page-toolbar ${className}`.trim()}>
      <div className="sr-only">
        <h2>{title}</h2>
        {subtitle && <p>{subtitle}</p>}
      </div>
      {back && (
        <Link to={back.to} state={back.state} className="btn page-back-button">
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{back.label}</span>
        </Link>
      )}
      {children}
      {onRefresh && (
        <div className="page-toolbar-actions">
          <RefreshButton onRefresh={onRefresh} />
        </div>
      )}
    </div>
  );
}
