import { authFetch } from '../../../services/api/client';

export function getCoursesApi(accessToken) {
  return authFetch('/teacher/courses', accessToken);
}

export function getCourseDetailApi(accessToken, courseId) {
  return authFetch(`/teacher/courses/${courseId}`, accessToken);
}

export function createCourseApi(accessToken, payload) {
  return authFetch('/teacher/courses', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateCourseApi(accessToken, courseId, payload) {
  return authFetch(`/teacher/courses/${courseId}`, accessToken, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteCourseApi(accessToken, courseId) {
  return authFetch(`/teacher/courses/${courseId}`, accessToken, {
    method: 'DELETE',
  });
}

export function getLessonDetailApi(accessToken, courseId, lessonId) {
  return authFetch(`/teacher/courses/${courseId}/lessons/${lessonId}`, accessToken);
}

export function createLessonApi(accessToken, courseId, payload) {
  return authFetch(`/teacher/courses/${courseId}/lessons`, accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateLessonApi(accessToken, courseId, lessonId, payload) {
  return authFetch(`/teacher/courses/${courseId}/lessons/${lessonId}`, accessToken, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteLessonApi(accessToken, courseId, lessonId) {
  return authFetch(`/teacher/courses/${courseId}/lessons/${lessonId}`, accessToken, {
    method: 'DELETE',
  });
}
