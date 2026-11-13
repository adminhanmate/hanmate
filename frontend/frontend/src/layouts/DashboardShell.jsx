import { useMemo } from 'react';
import DashboardHeader from '../components/dashboard/DashboardHeader';
import DashboardSidebar from '../components/dashboard/DashboardSidebar';

export default function DashboardShell({ brandSubtitle, navItems = [], onLogout, children, securityMode = false, onBack }) {
  const headerNavItems = useMemo(() => navItems, [navItems]);

  if (securityMode) {
    return (
      <div className="user-shell security-shell">
        <div className="user-content">
          <DashboardHeader
            navItems={headerNavItems}
            securityMode
            onBack={onBack}
            onLogout={onLogout}
            brandSubtitle={brandSubtitle}
          />
          <div className="dashboard-inner">{children}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="user-shell">
      <DashboardSidebar
        brandSubtitle={brandSubtitle}
        navItems={navItems}
        onLogout={onLogout}
      />

      <div className="user-content">
        <DashboardHeader navItems={headerNavItems} />
        <div className="dashboard-inner">{children}</div>
      </div>
    </div>
  );
}
