import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import DashboardShell from '../../layouts/DashboardShell';
import { buildUserMobileTabs, buildUserNavItems } from '../../components/dashboard/dashboard.config';
import UserDashboardContent from '../../features/dashboard/user/UserDashboardContent';
import AIExperience from '../../features/ai/components/AIExperience';
import { useAuth } from '../../features/auth/AuthContext';
import './UserPage.css';

export default function UserPage() {
  const { t } = useTranslation();
  const { user, accessToken } = useAuth();
  const studentAvatarUrl = user?.avatarUrl
    || user?.photoURL
    || user?.picture
    || user?.avatar
    || '';
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const activeTab = requestedTab === 'exam' || requestedTab === 'classes'
    ? requestedTab
    : requestedTab === 'ai' && user?.role === 'USER'
      ? 'ai'
      : 'lessons';

  function selectTab(tab) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      // Đổi tab thì đóng trang lớp đang mở (?class=...).
      next.delete('class');
      if (tab === 'lessons') next.delete('tab');
      else next.set('tab', tab);
      return next;
    });
  }

  const navItems = buildUserNavItems({ t, role: user?.role, activeKey: activeTab, onSelect: selectTab });

  const mobileTabs = buildUserMobileTabs({ t, role: user?.role, activeKey: activeTab, onSelect: selectTab });

  if (activeTab === 'ai') {
    return (
      <div className="user-page user-ai-fullscreen">
        <AIExperience
          accessToken={accessToken}
          studentName={user?.fullName?.trim() || 'Hải'}
          studentAvatarUrl={studentAvatarUrl}
        />
      </div>
    );
  }

  return (
    <div className="user-page">
      <DashboardShell
        brandSubtitle={t('dashboard.user.brandSubtitle')}
        navItems={navItems}
        mobileTabs={mobileTabs}
        mobileTabsLabel={t('header.menu')}
      >
        <UserDashboardContent activeTab={activeTab} />
      </DashboardShell>
    </div>
  );
}
