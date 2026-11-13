import { authFetch } from '../../services/api/client';

export function getLessonDetailApi(accessToken, courseId, lessonId) {
  return authFetch(`/user/courses/${courseId}/lessons/${lessonId}`, accessToken);
}
