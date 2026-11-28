import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import DashboardShell from '../../layouts/DashboardShell';
import { USER_DASHBOARD_NAV } from '../../components/dashboard/dashboard.config';
import UserDashboardContent from '../../features/dashboard/user/UserDashboardContent';
import './UserPage.css';

export default function UserPage() {
  const { t } = useTranslation();
  const [searchParams, setSearchParams] = useSearchParams();
  const activeTab = searchParams.get('tab') === 'exam' ? 'exam' : 'lessons';

  function selectTab(tab) {
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (tab === 'lessons') next.delete('tab');
      else next.set('tab', tab);
      return next;
    });
  }

  const navItems = USER_DASHBOARD_NAV.map((item) => ({
    ...item,
    label: t(item.labelKey),
    active: activeTab === item.key,
    onClick: () => selectTab(item.key),
  }));

  return (
    <div className="user-page">
      <DashboardShell
        brandSubtitle={t('dashboard.user.brandSubtitle')}
        navItems={navItems}
      >
        <UserDashboardContent activeTab={activeTab} />
      </DashboardShell>
    </div>
  );
}
