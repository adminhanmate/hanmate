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

/** Chặn: đưa học viên ra khỏi lớp, không cho dùng mã lớp vào lại cho tới khi bỏ chặn. */
export function blockClassMemberApi(accessToken, classId, userId) {
  return authFetch(`/teacher/classes/${classId}/members/${userId}/block`, accessToken, { method: 'POST' });
}

export function unblockClassMemberApi(accessToken, classId, userId) {
  return authFetch(`/teacher/classes/${classId}/blocks/${userId}`, accessToken, { method: 'DELETE' });
}

/** Khóa / mở khóa làm bài kiểm tra của học viên với các bài kiểm tra thuộc lớp. */
export function setClassExamLockApi(accessToken, classId, userId, locked) {
  return authFetch(`/teacher/classes/${classId}/members/${userId}/exam-lock`, accessToken, {
    method: 'POST',
    body: JSON.stringify({ locked }),
  });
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
