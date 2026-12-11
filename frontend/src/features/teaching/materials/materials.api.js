import { authFetch, authFetchForm } from '../../../services/api/client';

export function getLessonMaterialsApi(accessToken, courseId, lessonId) {
  return authFetch(`/teacher/courses/${courseId}/lessons/${lessonId}/materials`, accessToken);
}

export function getAllMaterialsApi(accessToken) {
  return authFetch('/teacher/courses/materials/all', accessToken);
}

export function addLessonMaterialApi(accessToken, courseId, lessonId, formData, transferOptions = {}) {
  return authFetchForm(`/teacher/courses/${courseId}/lessons/${lessonId}/materials`, accessToken, formData, {
    method: 'POST',
    ...transferOptions,
  });
}

export function updateLessonMaterialApi(accessToken, courseId, lessonId, materialId, formData, transferOptions = {}) {
  return authFetchForm(
    `/teacher/courses/${courseId}/lessons/${lessonId}/materials/${materialId}`,
    accessToken,
    formData,
    { method: 'PUT', ...transferOptions }
  );
}

export function deleteLessonMaterialApi(accessToken, courseId, lessonId, materialId) {
  return authFetch(`/teacher/courses/${courseId}/lessons/${lessonId}/materials/${materialId}`, accessToken, {
    method: 'DELETE',
  });
}
