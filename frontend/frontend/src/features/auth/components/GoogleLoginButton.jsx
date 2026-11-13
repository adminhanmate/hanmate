import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;

export default function GoogleLoginButton({ onSuccess, onError }) {
  const { t } = useTranslation();
  const buttonRef = useRef(null);
  const isInitializedRef = useRef(false); // Flag chặn initialize nhiều lần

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

    function renderGoogleButton() {
      if (!window.google?.accounts?.id || !buttonRef.current) return;

      // Chỉ initialize 1 lần duy nhất trong cả lifecycle
      if (!isInitializedRef.current) {
        window.google.accounts.id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          callback: (response) => {
            if (response?.credential) {
              onSuccessRef.current?.(response.credential);
            } else {
              onErrorRef.current?.(tRef.current('auth.google.error'));
            }
          },
        });
        isInitializedRef.current = true;
      }

      // Render lại giao diện nút vào DOM node
      buttonRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'outline',
        size: 'large',
        width: 320,
        text: 'continue_with',
      });
    }

    if (window.google?.accounts?.id) {
      renderGoogleButton();
    } else {
      const interval = setInterval(() => {
        if (window.google?.accounts?.id) {
          clearInterval(interval);
          renderGoogleButton();
        }
      }, 100);
      return () => clearInterval(interval);
    }
  }, []);

  if (!GOOGLE_CLIENT_ID) return null;

  return <div ref={buttonRef} style={{ display: 'flex', justifyContent: 'center' }} />;
}
