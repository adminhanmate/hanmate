import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../features/auth/AuthContext';
import AdminHeader from '../../features/admin/components/AdminHeader';
import AdminSidebar from '../../features/admin/components/AdminSidebar';
import AdminLayout from '../../features/admin/components/AdminLayout';
import AdminOverview from '../../features/admin/sections/overview/AdminOverview';
import UserManagement from '../../features/admin/sections/users/UserManagement';
import AdminCourses from '../../features/admin/sections/courses/AdminCourses';
import AdminUserPreview from '../../features/admin/sections/preview/AdminUserPreview';
import useAdminUsers from '../../features/admin/hooks/useAdminUsers';
import '../../features/admin/styles/AdminPage.css';

/**
 * Route entry for the Admin area.
 * Business modules stay under features/admin.
 */
export default function AdminPage() {
  const navigate = useNavigate();
  const { user, accessToken } = useAuth();
  const [activeSection, setActiveSection] = useState('overview');
  const [activeUserTab, setActiveUserTab] = useState('all');

  const adminUsers = useAdminUsers({ accessToken, activeSection, activeUserTab });

  function selectSection(section) {
    if (section === 'security') {
      navigate('/security');
      return;
    }
    setActiveSection(section);
    if (section === 'users') setActiveUserTab('all');
  }

  function navigateFromOverview(section, userTab = 'all') {
    setActiveSection(section);
    if (section === 'users') setActiveUserTab(userTab);
  }

  const content = {
    users: <UserManagement user={user} {...adminUsers} />,
    courses: <AdminCourses />,
    preview: <AdminUserPreview />,
    overview: (
      <AdminOverview
        user={user}
        users={adminUsers.users}
        stats={adminUsers.stats}
        loadingList={adminUsers.loadingList}
        onNavigate={navigateFromOverview}
      />
    ),
  }[activeSection] || null;

  return (
    <AdminLayout
      activeSection={activeSection}
      header={<AdminHeader activeSection={activeSection} onSelectSection={selectSection} />}
      sidebar={activeSection === 'users'
        ? <AdminSidebar activeUserTab={activeUserTab} onSelectUserTab={setActiveUserTab} />
        : null}
    >
      {content}
    </AdminLayout>
  );
}
