# Frontend architecture

## Principles

1. `pages/` contains route entry points only.
2. `features/` contains business capabilities and their UI/data logic.
3. `layouts/` contains page-shell composition and role-level layout.
4. `components/` contains reusable UI shared by multiple features.
5. Existing API endpoints are kept unchanged.
6. Existing CSS class names are intentionally preserved; visual refactors should be incremental.

## Current structure

```text
src/
├── app/
│   ├── App.jsx
│   └── routing/
├── pages/
│   ├── admin/AdminPage.jsx
│   ├── teacher/TeacherPage.jsx
│   ├── user/UserPage.jsx
│   ├── security/
│   ├── landing/
│   └── errors/
├── layouts/
│   └── DashboardShell.jsx
├── components/
│   ├── common/
│   ├── dashboard/
│   └── layout/
├── features/
│   ├── auth/
│   ├── admin/
│   ├── courses/
│   ├── exams/
│   ├── lessons/
│   ├── materials/
│   ├── teaching/
│   └── dashboard/
│       ├── user/
│       └── teacher/
├── services/api/
├── contexts/
└── styles/
```

## How to add future capabilities

For features such as chat, feedback, camera/OCR, AI, notifications, bookmarks, etc., create a self-contained feature:

```text
features/chat/
├── components/
├── hooks/
├── pages/
├── services/
└── chat.config.js
```

Then add only a thin route entry under `pages/` when the feature needs a URL.

A feature should own its API module, hooks and feature-specific components. Shared UI belongs in `components/`; role composition belongs in `layouts/`.

## Roles vs features

Roles (`admin`, `teacher`, `user`) control access and navigation. They should not own copies of every business feature.

For example, one `features/chat/` can serve USER, TEACHER and ADMIN with different navigation/permissions.

## API rule

Do not put endpoint strings directly into page components. Reuse the existing `*.api.js` modules and `services/api/client.js`.

## CSS rule

Do not rewrite global CSS to add a feature. Prefer existing class names and add a small feature stylesheet only when the feature genuinely needs new visual behavior.
