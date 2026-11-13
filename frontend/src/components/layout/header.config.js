/**
 * Cấu hình Header dùng chung cho toàn bộ ứng dụng.
 * Header.jsx chỉ chịu trách nhiệm hiển thị; menu theo role nằm ở đây.
 * Thêm role/menu mới tại đây để tránh sửa JSX ở nhiều nơi.
 */
export const HEADER_ROLE_CONFIG = {
  USER: {
    labelKey: 'common.roles.USER',
    home: '/user',
    links: [
      { key: 'dashboard', labelKey: 'header.roleHome', to: '/user' },
      { key: 'exam', labelKey: 'header.exam', to: '/user/exam' },
    ],
  },
  TEACHER: {
    labelKey: 'common.roles.TEACHER',
    home: '/teacher',
    links: [
      { key: 'dashboard', labelKey: 'header.roleHome', to: '/teacher' },
      { key: 'courses', labelKey: 'header.courses', to: '/courses/manage' },
      { key: 'preview', labelKey: 'header.previewUser', to: '/preview/user' },
    ],
  },
  ADMIN: {
    labelKey: 'common.roles.ADMIN',
    home: '/admin',
    links: [
      { key: 'dashboard', labelKey: 'header.roleHome', to: '/admin' },
      { key: 'courses', labelKey: 'header.courses', to: '/courses/manage' },
      { key: 'preview', labelKey: 'header.previewUser', to: '/preview/user' },
    ],
  },
};

export function getHeaderRoleConfig(role) {
  if (!role) return null;
  return HEADER_ROLE_CONFIG[String(role).toUpperCase()] || null;
}
