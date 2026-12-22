import { createContext, useContext, useEffect, useState } from 'react';

import {
  ACCESS_TOKEN_REFRESHED_EVENT,
  googleLoginApi,
  isTransientAuthError,
  loginApi,
  logoutApi,
  refreshApi,
  heartbeatApi,
} from './auth.api';
import { resolveAvatarUrl } from './avatarUrl';
import { setCurrentUserRole } from './currentRole';
import { getRefreshDelayMs, getTokenExpiryMs } from './tokenExpiry';

const AuthContext = createContext(null);
const SESSION_USER_KEY = 'hanmate-session-user';

// Khi khôi phục phiên lúc tải trang mà gặp lỗi tạm thời (server Render đang khởi động,
// mất mạng, 429, 5xx) thì thử lại thay vì đăng xuất người dùng ngay.
const INIT_RETRY_DELAYS_MS = [2_000, 5_000, 10_000];
const BACKGROUND_RETRY_DELAY_MS = 30_000;
const MAX_RETRY_AFTER_MS = 60_000;
const SESSION_EXPIRED_NOTICE = 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.';
const SERVER_UNREACHABLE_NOTICE =
  'Chưa kết nối được máy chủ để khôi phục phiên đăng nhập. Vui lòng thử lại sau ít phút.';

function readCachedUser() {
  try {
    const cached = sessionStorage.getItem(SESSION_USER_KEY);
    if (!cached) return null;
    const user = JSON.parse(cached);
    // Bản lưu từ phiên cũ có thể còn đường dẫn avatar tương đối.
    return user ? { ...user, avatarUrl: resolveAvatarUrl(user.avatarUrl) } : null;
  } catch {
    return null;
  }
}

function toSessionUser(data) {
  return {
    id: data.id,
    fullName: data.fullName,
    email: data.email,
    avatarUrl: resolveAvatarUrl(data.avatarUrl),
    role: data.role,
    examLocked: data.examLocked,
    authProvider: data.authProvider,
    passwordChangeRequired: data.passwordChangeRequired,
    lastLoginAt: data.lastLoginAt,
    lastSeenAt: data.lastSeenAt,
  };
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function retryDelayFor(error, fallbackMs) {
  return error?.retryAfter
    ? Math.min(error.retryAfter * 1000, MAX_RETRY_AFTER_MS)
    : fallbackMs;
}

async function refreshWithRetry(isCancelled) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await refreshApi();
    } catch (error) {
      // Timeout nghĩa là đã chờ cả phút - chỉ thử thêm một lần để không treo màn hình quá lâu.
      const timedOutTwice = error?.status === 408 && attempt >= 1;
      if (!isTransientAuthError(error) || attempt >= INIT_RETRY_DELAYS_MS.length
        || timedOutTwice || isCancelled()) {
        throw error;
      }
      await sleep(retryDelayFor(error, INIT_RETRY_DELAYS_MS[attempt]));
    }
  }
}

export function AuthProvider({ children }) {
  // Keep the non-sensitive identity snapshot for the first paint after reload.
  // The refresh cookie remains the only source of authentication authority.
  const [user, setUser] = useState(readCachedUser);
  const [accessToken, setAccessToken] = useState(null);
  const [loading, setLoading] = useState(true); // đang kiểm tra phiên đăng nhập cũ (refresh)
  // Thông báo hiển thị 1 lần ở trang login - dùng khi phiên bị buộc kết thúc
  // (tài khoản bị khóa, phiên hết hạn, không kết nối được máy chủ...).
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

  function applySession(data) {
    setUser(toSessionUser(data));
    setAccessToken(data.accessToken);
  }

  function endSession(notice = '') {
    setUser(null);
    setAccessToken(null);
    if (notice) setSessionNotice(notice);
  }

  // Khi tải lại trang, thử dùng refreshToken (cookie httpOnly) để khôi phục phiên.
  // StrictMode chạy effect 2 lần ở dev: refreshApi() gộp các lời gọi đồng thời nên
  // vẫn chỉ có một request, không bị backend coi là dùng lại refresh token.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const data = await refreshWithRetry(() => cancelled);
        if (cancelled) return;
        if (data) applySession(data);
        else endSession(); // chưa đăng nhập hoặc phiên đã hết - không cần thông báo
      } catch (error) {
        if (cancelled) return;
        if (error.status === 403) {
          // Tài khoản đã bị khóa trong lúc đang đăng nhập ở phiên trước -
          // cho trang Login biết lý do thay vì im lặng.
          endSession(error.message);
        } else {
          console.error('Auth initialization failed:', error);
          endSession(isTransientAuthError(error) ? SERVER_UNREACHABLE_NOTICE : error.message);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tự làm mới access token ~1 phút trước khi hết hạn (token chỉ sống 15 phút),
  // để người dùng không bị "văng" giữa chừng. Khi quay lại tab sau thời gian dài
  // (máy ngủ, tab bị trình duyệt tạm dừng timer) thì làm mới ngay nếu sắp hết hạn.
  useEffect(() => {
    if (!accessToken) return undefined;
    let cancelled = false;
    let timer = null;

    const schedule = (delayMs) => {
      clearTimeout(timer);
      timer = setTimeout(runRefresh, delayMs);
    };

    async function runRefresh() {
      try {
        const data = await refreshApi();
        if (cancelled) return;
        if (data) applySession(data); // accessToken đổi -> effect lên lịch lần kế tiếp
        else endSession(SESSION_EXPIRED_NOTICE);
      } catch (error) {
        if (cancelled) return;
        if (isTransientAuthError(error)) {
          schedule(retryDelayFor(error, BACKGROUND_RETRY_DELAY_MS));
        } else {
          endSession(error.message || SESSION_EXPIRED_NOTICE);
        }
      }
    }

    const handleVisibility = () => {
      if (document.visibilityState !== 'visible') return;
      const expiresAt = getTokenExpiryMs(accessToken);
      if (expiresAt !== null && expiresAt - Date.now() < 60_000) {
        clearTimeout(timer);
        runRefresh();
      }
    };

    schedule(getRefreshDelayMs(accessToken));
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accessToken]);

  // Các module API (authFetch, aiDocuments) tự refresh khi gặp 401 rồi phát sự kiện này.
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
    applySession(data);
    return data;
  }

  async function loginWithGoogle(googleIdToken) {
    const data = await googleLoginApi(googleIdToken);
    applySession(data);
    return data;
  }

  async function logout() {
    try {
      await logoutApi();
    } finally {
      // Dù backend logout lỗi/mất kết nối, frontend vẫn phải xóa phiên hiện tại.
      endSession();
    }
  }

  function clearLocalSession() {
    endSession();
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
        updateUser: (patch) => setUser((current) => {
          if (!current) return current;
          const next = { ...current, ...patch };
          if ('avatarUrl' in patch) next.avatarUrl = resolveAvatarUrl(patch.avatarUrl);
          return next;
        }),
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
