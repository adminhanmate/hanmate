import { authFetch } from '../../services/api/client';

// ---------- Giáo viên / admin: quản lý lớp riêng ----------

export function getClassesApi(accessToken) {
  return authFetch('/teacher/classes', accessToken);
}

export function getClassDetailApi(accessToken, classId) {
  return authFetch(`/teacher/classes/${classId}`, accessToken);
}

export function createClassApi(accessToken, payload) {
  return authFetch('/teacher/classes', accessToken, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateClassApi(accessToken, classId, payload) {
  return authFetch(`/teacher/classes/${classId}`, accessToken, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteClassApi(accessToken, classId) {
  return authFetch(`/teacher/classes/${classId}`, accessToken, { method: 'DELETE' });
}

export function rotateClassCodeApi(accessToken, classId) {
  return authFetch(`/teacher/classes/${classId}/code`, accessToken, { method: 'POST' });
}

export function approveClassMemberApi(accessToken, classId, userId) {
  return authFetch(`/teacher/classes/${classId}/members/${userId}/approve`, accessToken, { method: 'POST' });
}

export function removeClassMemberApi(accessToken, classId, userId) {
  return authFetch(`/teacher/classes/${classId}/members/${userId}`, accessToken, { method: 'DELETE' });
}

// ---------- Học viên: tham gia lớp bằng mã ----------

export function getMyClassesApi(accessToken) {
  return authFetch('/user/classes', accessToken);
}

export function joinClassApi(accessToken, code) {
  return authFetch('/user/classes/join', accessToken, {
    method: 'POST',
    body: JSON.stringify({ code }),
  });
}

export function leaveClassApi(accessToken, classId) {
  return authFetch(`/user/classes/${classId}`, accessToken, { method: 'DELETE' });
}
