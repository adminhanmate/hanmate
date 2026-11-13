import { authFetch } from '../../../services/api/client';

export function getTeacherDashboardApi(accessToken) {
  return authFetch('/teacher/dashboard', accessToken);
}

export function getStudentsApi(accessToken, keyword = '') {
  const params = new URLSearchParams();
  if (keyword) params.set('keyword', keyword);
  const query = params.toString();
  return authFetch(`/teacher/students${query ? `?${query}` : ''}`, accessToken);
}

