import { lazy, Suspense } from 'react';
import { useSearchParams, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../../features/auth/AuthContext';
import DashboardShell from '../../layouts/DashboardShell';
import { buildAdminMobileTabs, buildAdminNavItems } from '../../features/admin/config/adminNavigation';
import useAdminUsers from '../../features/admin/hooks/useAdminUsers';
import DataLoader from '../../components/common/DataLoader';
import '../../features/admin/styles/AdminPage.css';

const AdminOverview = lazy(() => import('../../features/admin/sections/overview/AdminOverview'));
const UserManagement = lazy(() => import('../../features/admin/sections/users/UserManagement'));
const AdminCourses = lazy(() => import('../../features/admin/sections/courses/AdminCourses'));
const AdminClasses = lazy(() => import('../../features/classes/pages/ClassManagementPage'));
const AdminUserPreview = lazy(() => import('../../features/admin/sections/preview/AdminUserPreview'));
const AIDataManagement = lazy(() => import('../../features/admin/sections/ai-data/AIDataManagement'));

/**
 * Route entry for the Admin area.
 * Business modules stay under features/admin.
 */
export default function AdminPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user, accessToken } = useAuth();
  const sections = ['overview', 'users', 'courses', 'classes', 'preview', 'ai-data'];
  const requestedSection = searchParams.get('section');
  const activeSection = sections.includes(requestedSection) ? requestedSection : 'overview';
  const tabs = ['all', 'online', 'offline', 'user', 'teacher', 'locked'];
  const requestedTab = searchParams.get('tab');
  const activeUserTab = tabs.includes(requestedTab) ? requestedTab : 'all';

  function selectAdminContent(section, userTab = 'all') {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (section === 'overview') next.delete('section');
      else next.set('section', section);

      if (section === 'users' && userTab !== 'all') next.set('tab', userTab);
      else next.delete('tab');

      return next;
    });
  }

  const adminUsers = useAdminUsers({ accessToken, activeSection, activeUserTab });

  function selectSection(section) {
    if (section === 'security') {
      navigate('/security');
      return;
    }
    selectAdminContent(section);
  }

  function navigateFromOverview(section, userTab = 'all') {
    selectAdminContent(section, userTab);
  }

  const content = {
    users: (
      <UserManagement
        user={user}
        accessToken={accessToken}
        activeUserTab={activeUserTab}
        onSelectUserTab={(tab) => selectAdminContent('users', tab)}
        {...adminUsers}
      />
    ),
    courses: <AdminCourses />,
    classes: (
      <section className="admin-main-module admin-course-module">
        <AdminClasses embedded />
      </section>
    ),
    preview: <AdminUserPreview />,
    'ai-data': <AIDataManagement accessToken={accessToken} />,
    overview: (
      <AdminOverview
        user={user}
        users={adminUsers.users}
        stats={adminUsers.stats}
        loadingList={adminUsers.loadingList}
        sessionSummary={adminUsers.sessionSummary}
        loadingSessionSummary={adminUsers.loadingSessionSummary}
        sessionSummaryError={adminUsers.sessionSummaryError}
        onRefreshSessionSummary={adminUsers.refreshSessionSummary}
        error={adminUsers.error}
        onRefresh={adminUsers.refreshUsers}
        onNavigate={navigateFromOverview}
      />
    ),
  }[activeSection] || null;

  return (
    // Cùng khung với trang học viên/giáo viên: header + menu trên máy tính, thanh tab đáy trên điện thoại.
    <DashboardShell
      className="admin-shell"
      brandSubtitle={t('dashboard.admin.brandSubtitle')}
      navItems={buildAdminNavItems({ t, activeKey: activeSection, onSelect: selectSection })}
      mobileTabs={buildAdminMobileTabs({ t, activeKey: activeSection, onSelect: selectSection })}
      mobileTabsLabel={t('header.menu')}
    >
      <div className="admin-page">
        <main className="admin-content">
          <Suspense fallback={<DataLoader label={t('dashboard.admin.loadingData')} />}>
            {content}
          </Suspense>
        </main>
      </div>
    </DashboardShell>
  );
}
