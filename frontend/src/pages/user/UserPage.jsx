import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import DashboardShell from '../../layouts/DashboardShell';
import { USER_DASHBOARD_NAV, buildUserMobileTabs } from '../../components/dashboard/dashboard.config';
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
  const activeTab = requestedTab === 'exam'
    ? 'exam'
    : requestedTab === 'ai' && user?.role === 'USER'
      ? 'ai'
      : 'lessons';

  function selectTab(tab) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (tab === 'lessons') next.delete('tab');
      else next.set('tab', tab);
      return next;
    });
  }

  const navItems = USER_DASHBOARD_NAV
    .filter((item) => item.key !== 'ai' || user?.role === 'USER')
    .map((item) => ({
      ...item,
      label: t(item.labelKey),
      status: item.statusKey ? t(item.statusKey) : undefined,
      active: activeTab === item.key,
      onClick: () => selectTab(item.key),
    }));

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
