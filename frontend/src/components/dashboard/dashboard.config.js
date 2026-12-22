export const USER_DASHBOARD_NAV = [
  { key: 'lessons', labelKey: 'dashboard.user.navLessons', icon: 'book' },
  { key: 'exam', labelKey: 'dashboard.user.navExam', icon: 'exam' },
  {
    key: 'ai',
    labelKey: 'dashboard.user.navAI',
    icon: 'messages',
  },
];

/**
 * Tab của thanh đáy màn hình (điện thoại) cho học viên: Bài học · Bài thi · AI · Cá nhân.
 * activeKey: 'lessons' | 'exam' | 'ai' | 'profile'. onSelect(key) dùng khi đang ở trang /user
 * (đổi tab tại chỗ); không có onSelect thì các tab là link sang /user?tab=...
 */
export function buildUserMobileTabs({ t, role, activeKey, onSelect }) {
  const tabs = USER_DASHBOARD_NAV
    .filter((item) => item.key !== 'ai' || role === 'USER')
    .map((item) => ({
      key: item.key,
      label: t(item.labelKey),
      icon: item.icon,
      active: activeKey === item.key,
      ...(onSelect
        ? { onClick: () => onSelect(item.key) }
        : { to: item.key === 'lessons' ? '/user' : `/user?tab=${item.key}` }),
    }));
  tabs.push({
    key: 'profile',
    label: t('dashboard.user.navPersonal'),
    icon: 'user',
    active: activeKey === 'profile',
    to: '/security',
  });
  return tabs;
}

/**
 * Tab của thanh đáy màn hình (điện thoại) cho giáo viên:
 * Học viên · Bài học · Tài liệu · Xem trước · Cá nhân. Tab đang chọn theo đường dẫn hiện tại.
 */
export function buildTeacherMobileTabs({ t, pathname }) {
  return [
    { key: 'students', label: t('dashboard.teacher.tabStudents'), icon: 'graduation', to: '/teacher' },
    { key: 'courses', label: t('dashboard.teacher.tabCourses'), icon: 'book', to: '/courses/manage' },
    { key: 'materials', label: t('dashboard.teacher.tabMaterials'), icon: 'folder', to: '/courses/materials' },
    { key: 'preview', label: t('dashboard.teacher.tabPreview'), icon: 'eye', to: '/preview/user' },
    { key: 'profile', label: t('dashboard.user.navPersonal'), icon: 'user', to: '/security' },
  ].map((item) => ({ ...item, active: pathname === item.to }));
}

export const TEACHER_DASHBOARD_NAV = [
  { key: 'students', labelKey: 'common.nav.students', icon: 'graduation', to: '/teacher' },
  { key: 'userPreview', labelKey: 'common.nav.userPreview', icon: 'eye', to: '/preview/user' },
  { key: 'courses', labelKey: 'common.nav.courses', icon: 'book', to: '/courses/manage' },
];
