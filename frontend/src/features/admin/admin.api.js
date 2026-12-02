import { authFetch } from '../../services/api/client';

// filters: { role?: 'USER'|'TEACHER'|'ADMIN', keyword?: string }
export function getAllUsersApi(accessToken, filters = {}) {
  const params = new URLSearchParams();
  if (filters.role) params.set('role', filters.role);
  if (filters.keyword) params.set('keyword', filters.keyword);
  const query = params.toString();
  return authFetch(`/admin/users${query ? `?${query}` : ''}`, accessToken);
}

export function getAdminSessionSummaryApi(accessToken) {
  return authFetch('/admin/users/session-summary', accessToken);
}

export function updateUserRoleApi(accessToken, userId, role) {
  return authFetch(`/admin/users/${userId}/role`, accessToken, {
    method: 'PUT',
    body: JSON.stringify({ role }),
  });
}

// Khóa (enabled=false) / mở khóa (enabled=true) 1 tài khoản TEACHER hoặc USER.
export function setUserStatusApi(accessToken, userId, enabled) {
  return authFetch(`/admin/users/${userId}/status`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify({ enabled }),
  });
}

// Xóa vĩnh viễn 1 tài khoản TEACHER hoặc USER.
export function deleteUserApi(accessToken, userId) {
  return authFetch(`/admin/users/${userId}`, accessToken, {
    method: 'DELETE',
  });
}

// Khóa/mở khóa riêng quyền làm bài thi của USER - chỉ ADMIN.
export function setUserExamLockApi(accessToken, userId, examLocked) {
  return authFetch(`/admin/users/${userId}/exam-lock`, accessToken, {
    method: 'PATCH',
    body: JSON.stringify({ examLocked }),
  });
}
