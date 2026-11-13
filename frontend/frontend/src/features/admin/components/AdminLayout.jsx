export default function AdminLayout({
  activeSection,
  header,
  sidebar,
  children,
}) {
  return (
    <div
      className={`admin-page ${
        activeSection !== 'overview' ? 'has-admin-sidebar' : ''
      }`}
    >
      {header}

      <div className="admin-body">
        {sidebar}
        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}
