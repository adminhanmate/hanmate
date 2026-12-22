import MobileTabBar from '../../../components/dashboard/MobileTabBar';

// mobileTabs: thanh tab đáy màn hình trên điện thoại (thay cho menu cuộn ngang ở header).
export default function AdminLayout({
  header,
  sidebar,
  children,
  mobileTabs = [],
  mobileTabsLabel,
}) {
  const classes = ['admin-page'];
  if (sidebar) classes.push('has-admin-sidebar');
  if (mobileTabs.length > 0) classes.push('has-mobile-tabbar');

  return (
    <div className={classes.join(' ')}>
      {header}

      <div className="admin-body">
        {sidebar}
        <main className="admin-content">{children}</main>
      </div>
      <MobileTabBar items={mobileTabs} label={mobileTabsLabel} />
    </div>
  );
}
