import { useTranslation } from 'react-i18next';
import { useAuth } from '../../auth/AuthContext';
import StudentPageShell, { StudentPageHeader } from '../../../layouts/StudentPageShell';
import MyExamsList from '../components/MyExamsList';

/** Trang "Bài kiểm tra" của học viên: mọi bài kiểm tra đã công bố của các bài học được xem. */
export default function ExamListPage() {
  const { t } = useTranslation();
  const { accessToken } = useAuth();
  return (
    <StudentPageShell activeKey="exam">
      <StudentPageHeader back={{ to: '/user', label: t('dashboard.exam.backToUser') }} title={t('exams.list.title')} />
      <MyExamsList accessToken={accessToken} />
    </StudentPageShell>
  );
}
