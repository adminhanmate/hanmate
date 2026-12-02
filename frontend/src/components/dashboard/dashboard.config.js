export const USER_DASHBOARD_NAV = [
  { key: 'lessons', labelKey: 'dashboard.user.navLessons', icon: '📚' },
  { key: 'exam', labelKey: 'dashboard.user.navExam', icon: '📝' },
  {
    key: 'ai',
    labelKey: 'dashboard.user.navAI',
    statusKey: 'dashboard.user.aiStatus',
    icon: '✨',
  },
];

export const TEACHER_DASHBOARD_NAV = [
  { key: 'students', labelKey: 'common.nav.students', icon: '🎓', to: '/teacher' },
  { key: 'userPreview', labelKey: 'common.nav.userPreview', icon: '👀', to: '/preview/user' },
  { key: 'courses', labelKey: 'common.nav.courses', icon: '📖', to: '/courses/manage' },
];
