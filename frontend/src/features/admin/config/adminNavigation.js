export const ADMIN_MAIN_NAV = [
  {
    key: 'overview',
    labelKey: 'dashboard.admin.overview',
    icon: 'grid',
  },
  {
    key: 'users',
    labelKey: 'common.nav.users',
    icon: 'users',
  },
  {
    key: 'courses',
    labelKey: 'common.nav.courses',
    icon: 'book',
  },
  {
    key: 'classes',
    labelKey: 'common.nav.classes',
    icon: 'school',
  },
  {
    key: 'preview',
    labelKey: 'dashboard.admin.previewUser',
    icon: 'eye',
  },
  {
    key: 'ai-data',
    labelKey: 'dashboard.admin.aiData.nav',
    icon: 'database',
  },
];

// Nhãn ngắn cho thanh tab đáy màn hình (điện thoại); mục nào không có thì dùng labelKey.
const ADMIN_MOBILE_LABELS = {
  courses: 'dashboard.teacher.tabCourses',
  classes: 'dashboard.teacher.tabClasses',
  preview: 'dashboard.teacher.tabPreview',
};

/** Menu ở header (máy tính) cho admin — dùng chung header với trang học viên/giáo viên. */
export function buildAdminNavItems({ t, activeKey, onSelect }) {
  return ADMIN_MAIN_NAV.map((item) => ({
    key: item.key,
    label: t(item.labelKey),
    icon: item.icon,
    active: activeKey === item.key,
    onClick: () => onSelect(item.key),
  }));
}

/** Tab của thanh đáy màn hình (điện thoại) cho admin — cùng kiểu với trang học viên/giáo viên. */
export function buildAdminMobileTabs({ t, activeKey, onSelect }) {
  return ADMIN_MAIN_NAV.map((item) => ({
    key: item.key,
    label: t(ADMIN_MOBILE_LABELS[item.key] || item.labelKey),
    icon: item.icon,
    active: activeKey === item.key,
    onClick: () => onSelect(item.key),
  }));
}

export const ADMIN_USER_TABS = [
  { key: 'all', labelKey: 'dashboard.admin.all', icon: 'users' },
  { key: 'online', labelKey: 'dashboard.admin.online', icon: 'online' },
  { key: 'offline', labelKey: 'dashboard.admin.offline', icon: 'offline' },
  { key: 'user', labelKey: 'dashboard.admin.user', icon: 'user' },
  { key: 'teacher', labelKey: 'dashboard.admin.teacher', icon: 'graduation' },
  { key: 'locked', labelKey: 'dashboard.admin.locked', icon: 'lock' },
];

export const ADMIN_ROLES = ['USER', 'TEACHER', 'ADMIN'];
