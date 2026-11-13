# Dashboard feature composition

The role dashboard route pages are intentionally thin.

- `pages/user/UserPage.jsx` owns route-level composition and user navigation state.
- `features/dashboard/user/UserDashboardContent.jsx` owns user dashboard content/data.
- `pages/teacher/TeacherPage.jsx` owns route-level composition and navigation.
- `features/dashboard/teacher/TeacherDashboardContent.jsx` owns teacher dashboard content/data.

`DashboardShell`, `DashboardHeader` and `DashboardSidebar` remain shared UI. Existing CSS class names are preserved.
