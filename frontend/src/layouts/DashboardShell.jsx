import DashboardHeader from '../components/dashboard/DashboardHeader';
import DashboardSidebar from '../components/dashboard/DashboardSidebar';
import MobileTabBar from '../components/dashboard/MobileTabBar';

// mobileTabs: các tab hiện ở thanh đáy màn hình trên điện thoại (thay cho menu ở header).
// className: class thêm cho khung ngoài (vd. 'admin-shell') để từng trang tinh chỉnh riêng.
export default function DashboardShell({ brandSubtitle, navItems = [], children, securityMode = false, onBack, mobileTabs = [], mobileTabsLabel, className = '' }) {
  const tabbarClass = `${mobileTabs.length > 0 ? ' has-mobile-tabbar' : ''}${className ? ` ${className}` : ''}`;

  if (securityMode) {
    return (
      <div className={`user-shell security-shell${tabbarClass}`}>
        <div className="user-content">
          <DashboardHeader
            securityMode
            onBack={onBack}
            brandSubtitle={brandSubtitle}
          />
          <div className="dashboard-inner">{children}</div>
        </div>
        <MobileTabBar items={mobileTabs} label={mobileTabsLabel} />
      </div>
    );
  }

  return (
    <div className={`user-shell${tabbarClass}`}>
      <header className="dashboard-app-header">
        <div className="dashboard-app-header-inner">
          <DashboardSidebar
            navItems={navItems}
          />
        </div>
      </header>

      <div className="user-content">
        <div className="dashboard-inner">{children}</div>
      </div>
      <MobileTabBar items={mobileTabs} label={mobileTabsLabel} />
    </div>
  );
}
