// Vai trò của người dùng đang đăng nhập, để các module gọi API (không nằm trong
// cây React nên không dùng được useAuth) có thể điều chỉnh thông báo theo vai trò.
// AuthProvider cập nhật giá trị này mỗi khi user thay đổi.
let currentRole = null;

export function setCurrentUserRole(role) {
  currentRole = role || null;
}

export function getCurrentUserRole() {
  return currentRole;
}
