export const USER_DASHBOARD_NAV = [
  { key: 'lessons', labelKey: 'dashboard.user.navLessons', icon: 'book' },
  { key: 'exam', labelKey: 'dashboard.user.navExam', icon: 'exam' },
  {
    key: 'ai',
    labelKey: 'dashboard.user.navAI',
    icon: 'messages',
  },
];

export const TEACHER_DASHBOARD_NAV = [
  { key: 'students', labelKey: 'common.nav.students', icon: 'graduation', to: '/teacher' },
  { key: 'userPreview', labelKey: 'common.nav.userPreview', icon: 'eye', to: '/preview/user' },
  { key: 'courses', labelKey: 'common.nav.courses', icon: 'book', to: '/courses/manage' },
];
