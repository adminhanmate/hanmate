import { createContext, useContext, useEffect, useState } from 'react';

import {
  ACCESS_TOKEN_REFRESHED_EVENT,
  googleLoginApi,
  loginApi,
  logoutApi,
  refreshApi,
  heartbeatApi,
} from './auth.api';
import { setCurrentUserRole } from './currentRole';

const AuthContext = createContext(null);
const SESSION_USER_KEY = 'hanmate-session-user';

function readCachedUser() {
  try {
    const cached = sessionStorage.getItem(SESSION_USER_KEY);
    return cached ? JSON.parse(cached) : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }) {
  // Keep the non-sensitive identity snapshot for the first paint after reload.
  // The refresh cookie remains the only source of authentication authority.
  const [user, setUser] = useState(readCachedUser);
  const [accessToken, setAccessToken] = useState(null);
  const [loading, setLoading] = useState(true); // đang kiểm tra phiên đăng nhập cũ (refresh)
  // Thông báo hiển thị 1 lần ở trang login - dùng khi phiên bị buộc kết
  // thúc do tài khoản bị khóa (không phải do người dùng chủ động logout).
  const [sessionNotice, setSessionNotice] = useState('');

  useEffect(() => {
    setCurrentUserRole(user?.role);
    try {
      if (user) sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));
      else sessionStorage.removeItem(SESSION_USER_KEY);
    } catch {
      // Storage can be unavailable in private browsing; session restore still works.
    }
  }, [user]);

  // Khi tải lại trang, thử dùng refreshToken (cookie httpOnly) để khôi phục phiên
  useEffect(() => {
    (async () => {
      try {
        const data = await refreshApi();

        if (data) {
          setUser({
            id: data.id,
            fullName: data.fullName,
            email: data.email,
            avatarUrl: data.avatarUrl,
            role: data.role,
            examLocked: data.examLocked,
            authProvider: data.authProvider,
            passwordChangeRequired: data.passwordChangeRequired,
            lastLoginAt: data.lastLoginAt,
            lastSeenAt: data.lastSeenAt,
          });

          setAccessToken(data.accessToken);
        } else {
          // Chưa đăng nhập hoặc refresh token không hợp lệ
          setUser(null);
          setAccessToken(null);
        }
      } catch (error) {
        setUser(null);
        setAccessToken(null);
        if (error.status === 403) {
          // Tài khoản đã bị khóa trong lúc đang đăng nhập ở phiên trước -
          // lưu lại thông báo để trang Login hiển thị cho người dùng biết
          // lý do vì sao họ bị đá về đây, thay vì im lặng.
          setSessionNotice(error.message);
        } else {
          console.error('Auth initialization failed:', error);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  useEffect(() => {
    const handleAccessTokenRefreshed = (event) => {
      const refreshedToken = event.detail?.accessToken;
      if (typeof refreshedToken === 'string' && refreshedToken) {
        setAccessToken(refreshedToken);
      }
    };

    window.addEventListener(
      ACCESS_TOKEN_REFRESHED_EVENT,
      handleAccessTokenRefreshed,
    );
    return () => {
      window.removeEventListener(
        ACCESS_TOKEN_REFRESHED_EVENT,
        handleAccessTokenRefreshed,
      );
    };
  }, []);

  function clearSessionNotice() {
    setSessionNotice('');
  }


  async function login({ email, password, rememberMe }) {
    const data = await loginApi({ email, password, rememberMe });
    setUser({ id: data.id, fullName: data.fullName, email: data.email, avatarUrl: data.avatarUrl, role: data.role, examLocked: data.examLocked, authProvider: data.authProvider, passwordChangeRequired: data.passwordChangeRequired, lastLoginAt: data.lastLoginAt, lastSeenAt: data.lastSeenAt });
    setAccessToken(data.accessToken);
    return data;
  }

  async function loginWithGoogle(googleIdToken) {
    const data = await googleLoginApi(googleIdToken);
    setUser({ id: data.id, fullName: data.fullName, email: data.email, avatarUrl: data.avatarUrl, role: data.role, examLocked: data.examLocked, authProvider: data.authProvider, passwordChangeRequired: data.passwordChangeRequired, lastLoginAt: data.lastLoginAt, lastSeenAt: data.lastSeenAt });
    setAccessToken(data.accessToken);
    return data;
  }

  async function logout() {
    try {
      await logoutApi();
    } finally {
      // Dù backend logout lỗi/mất kết nối, frontend vẫn phải xóa phiên hiện tại.
      setUser(null);
      setAccessToken(null);
    }
  }

  function clearLocalSession() {
    setUser(null);
    setAccessToken(null);
  }

  // Heartbeat mỗi 5 phút để backend biết người dùng còn hoạt động.
  // Admin/Teacher kiểm tra danh sách mỗi 10 phút; nếu lastSeen quá 10 phút
  // thì tài khoản được xem là offline.
  useEffect(() => {
    if (!accessToken) return;

    const sendHeartbeat = async () => {
      try {
        await heartbeatApi(accessToken);
        setUser((current) => current ? { ...current, lastSeenAt: new Date().toISOString() } : current);
      } catch (error) {
        // Không làm văng phiên chỉ vì một heartbeat lỗi mạng.
        console.warn('Heartbeat failed:', error);
      }
    };

    sendHeartbeat();
    const timer = setInterval(sendHeartbeat, 5 * 60 * 1000);
    return () => clearInterval(timer);
  }, [accessToken]);

  return (
    <AuthContext.Provider
      value={{
        user,
        accessToken,
        loading,
        login,
        loginWithGoogle,
        logout,
        clearLocalSession,
        sessionNotice,
        clearSessionNotice,
        updateUser: (patch) => setUser((current) => current ? { ...current, ...patch } : current),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth phải được dùng bên trong <AuthProvider>');
  return ctx;
}
