import { authFetch, authFetchForm } from '../../../services/api/client';

export function getLessonMaterialsApi(accessToken, courseId, lessonId) {
  return authFetch(`/teacher/courses/${courseId}/lessons/${lessonId}/materials`, accessToken);
}

export function getAllMaterialsApi(accessToken) {
  return authFetch('/teacher/courses/materials/all', accessToken);
}

export function addLessonMaterialApi(accessToken, courseId, lessonId, formData) {
  return authFetchForm(`/teacher/courses/${courseId}/lessons/${lessonId}/materials`, accessToken, formData, {
    method: 'POST',
  });
}

export function updateLessonMaterialApi(accessToken, courseId, lessonId, materialId, formData) {
  return authFetchForm(
    `/teacher/courses/${courseId}/lessons/${lessonId}/materials/${materialId}`,
    accessToken,
    formData,
    { method: 'PUT' }
  );
}

export function deleteLessonMaterialApi(accessToken, courseId, lessonId, materialId) {
  return authFetch(`/teacher/courses/${courseId}/lessons/${lessonId}/materials/${materialId}`, accessToken, {
    method: 'DELETE',
  });
}
