# Admin feature

The Admin area is split by responsibility:

- `pages/AdminPage.jsx` — orchestration only.
- `components/` — shell/header/sidebar.
- `sections/` — screen modules.
- `hooks/useAdminUsers.js` — user data and mutations.
- `config/adminNavigation.js` — navigation/filter definitions.
- `styles/AdminPage.css` — existing Admin CSS preserved as much as possible.

When adding a new Admin section, add a module under `sections/`, then register it in `pages/AdminPage.jsx` and `config/adminNavigation.js` if it needs navigation.

The existing `features/admin/admin.api.js` is unchanged.
