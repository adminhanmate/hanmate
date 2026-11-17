import DashboardHeader from '../components/dashboard/DashboardHeader';
import DashboardSidebar from '../components/dashboard/DashboardSidebar';

export default function DashboardShell({ brandSubtitle, navItems = [], children, securityMode = false, onBack }) {
  if (securityMode) {
    return (
      <div className="user-shell security-shell">
        <div className="user-content">
          <DashboardHeader
            securityMode
            onBack={onBack}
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
      />

      <div className="user-content">
        <DashboardHeader />
        <div className="dashboard-inner">{children}</div>
      </div>
    </div>
  );
}
