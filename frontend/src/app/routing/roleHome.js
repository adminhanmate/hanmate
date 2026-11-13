// Xác định trang mặc định tương ứng với từng role sau khi đăng nhập/đăng ký.
export function getHomePathForRole(role) {
  switch (role) {
    case 'ADMIN':
      return '/admin';
    case 'TEACHER':
      return '/teacher';
    case 'USER':
    default:
      return '/user';
  }
}
