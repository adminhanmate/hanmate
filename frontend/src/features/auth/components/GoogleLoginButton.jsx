import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
let googleInitialized = false;
let activeCallbacks = null;

/**
 * Nút đăng nhập Google (Google Identity Services).
 *
 * - Trong lúc script Google chưa tải xong, hiển thị dòng "Đang tải..." thay cho khoảng trống.
 * - `loading` = true: phủ lớp "đang xử lý" lên nút (spinner + `loadingText`) và chặn bấm lại,
 *   dùng khi trang cha đang gửi token Google lên backend.
 */
export default function GoogleLoginButton({
  onSuccess,
  onError,
  text = 'continue_with',
  loading = false,
  loadingText,
}) {
  const { t } = useTranslation();
  const buttonRef = useRef(null);
  const [buttonReady, setButtonReady] = useState(false);

  const onSuccessRef = useRef(onSuccess);
  const onErrorRef = useRef(onError);
  const tRef = useRef(t);

  useEffect(() => {
    onSuccessRef.current = onSuccess;
    onErrorRef.current = onError;
    tRef.current = t;
  }, [onSuccess, onError, t]);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    const callbacks = { onSuccessRef, onErrorRef, tRef };
    activeCallbacks = callbacks;

    function renderGoogleButton() {
      if (!window.google?.accounts?.id || !buttonRef.current) return;

      if (!googleInitialized) {
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (response) => {
            const currentCallbacks = activeCallbacks;
            if (!currentCallbacks) return;
            if (response?.credential) {
              currentCallbacks.onSuccessRef.current?.(response.credential);
            } else {
              currentCallbacks.onErrorRef.current?.(currentCallbacks.tRef.current('auth.google.error'));
            }
          },
        });
        googleInitialized = true;
      }

      buttonRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'outline',
        size: 'large',
        width: 320,
        text,
      });
      setButtonReady(true);
    }

    if (window.google?.accounts?.id) {
      renderGoogleButton();
      return () => {
        if (activeCallbacks === callbacks) activeCallbacks = null;
      };
    } else {
      const interval = setInterval(() => {
        if (window.google?.accounts?.id) {
          clearInterval(interval);
          renderGoogleButton();
        }
      }, 100);
      return () => {
        clearInterval(interval);
        if (activeCallbacks === callbacks) activeCallbacks = null;
      };
    }
  }, [text]);

  if (!GOOGLE_CLIENT_ID) return null;

  return (
    <div className="google-login" aria-busy={loading || !buttonReady}>
      {!buttonReady && (
        <div className="google-login-placeholder" role="status">
          <span className="auth-spinner" aria-hidden="true" />
          {t('auth.google.loadingButton')}
        </div>
      )}

      <div
        ref={buttonRef}
        className="google-login-button"
        style={{ display: buttonReady ? 'flex' : 'none' }}
        inert={loading}
      />

      {loading && (
        <div className="google-login-overlay" role="status" aria-live="polite">
          <span className="auth-spinner" aria-hidden="true" />
          <span>{loadingText || t('auth.google.verifying')}</span>
        </div>
      )}
    </div>
  );
}
