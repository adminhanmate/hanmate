import { authFetch } from '../../services/api/client';

export function getCoursesApi(accessToken) {
  return authFetch('/user/courses', accessToken);
}

export function getCourseDetailApi(accessToken, courseId) {
  return authFetch(`/user/courses/${courseId}`, accessToken);
}
