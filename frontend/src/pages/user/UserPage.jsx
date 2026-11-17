import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import DashboardShell from '../../layouts/DashboardShell';
import { USER_DASHBOARD_NAV } from '../../components/dashboard/dashboard.config';
import UserDashboardContent from '../../features/dashboard/user/UserDashboardContent';
import './UserPage.css';

export default function UserPage() {
  const { t } = useTranslation();
  const [activeTab, setActiveTab] = useState('lessons');

  const navItems = USER_DASHBOARD_NAV.map((item) => ({
    ...item,
    label: t(item.labelKey),
    active: activeTab === item.key,
    onClick: () => setActiveTab(item.key),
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
