import { authFetch } from '../../services/api/client';

// ---------- Học viên: làm bài kiểm tra ----------

/** { examLocked, exams[] } - bài kiểm tra đã công bố của các bài học lớn được xem (lọc theo courseId nếu có). */
export function getMyExamsApi(accessToken, courseId) {
  const query = courseId ? `?courseId=${encodeURIComponent(courseId)}` : '';
  return authFetch(`/user/exams${query}`, accessToken);
}

export function startExamApi(accessToken, examId) {
  return authFetch(`/user/exams/${encodeURIComponent(examId)}/start`, accessToken, { method: 'POST' });
}

export function submitExamApi(accessToken, attemptId, answers) {
  return authFetch(`/user/exams/attempts/${encodeURIComponent(attemptId)}/submit`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ answers }),
  });
}

// ---------- Giáo viên / admin: soạn bài kiểm tra ----------

export function getCourseExamsApi(accessToken, courseId) {
  return authFetch(`/teacher/courses/${encodeURIComponent(courseId)}/exams`, accessToken);
}

export function getManagedExamApi(accessToken, examId) {
  return authFetch(`/teacher/exams/${encodeURIComponent(examId)}`, accessToken);
}

export function createExamApi(accessToken, courseId, payload) {
  return authFetch(`/teacher/courses/${encodeURIComponent(courseId)}/exams`, accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateExamApi(accessToken, examId, payload) {
  return authFetch(`/teacher/exams/${encodeURIComponent(examId)}`, accessToken, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteExamApi(accessToken, examId) {
  return authFetch(`/teacher/exams/${encodeURIComponent(examId)}`, accessToken, { method: 'DELETE' });
}

/** Kết quả làm bài theo từng học viên: { exam, summary, students[] }. */
export function getExamResultsApi(accessToken, examId) {
  return authFetch(`/teacher/exams/${encodeURIComponent(examId)}/results`, accessToken);
}
