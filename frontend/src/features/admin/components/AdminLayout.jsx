export default function AdminLayout({
  header,
  sidebar,
  children,
}) {
  return (
    <div
      className={`admin-page ${sidebar ? 'has-admin-sidebar' : ''}`}
    >
      {header}

      <div className="admin-body">
        {sidebar}
        <main className="admin-content">{children}</main>
      </div>
    </div>
  );
}
