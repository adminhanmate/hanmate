import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../AuthContext';
import { getHomePathForRole } from '../../../app/routing/roleHome';
import GoogleLoginButton from '../components/GoogleLoginButton';
import PasswordInput from '../../../components/common/PasswordInput';

export default function Login({ onSwitch }) {
  const { t } = useTranslation();
  const { login, loginWithGoogle, sessionNotice, clearSessionNotice } = useAuth();
  const navigate = useNavigate();

  function switchAuth(view) {
    if (onSwitch) {
      onSwitch(view);
    } else {
      navigate(view === 'register' ? '/register' : '/forgot-password');
    }
  }

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // Trạng thái đăng nhập Google: '' (rảnh) | 'verifying' (đang gửi token lên backend)
  // | 'redirecting' (đã đăng nhập, đang chuyển trang)
  const [googleStatus, setGoogleStatus] = useState('');
  const googleBusy = googleStatus !== '';
  const formBusy = submitting || googleBusy;

  // Nếu phiên trước bị kết thúc do tài khoản bị khóa, hiển thị thông báo đó
  // ngay khi vào trang login, rồi dọn dẹp để không hiện lại ở lần sau.
  useEffect(() => {
    if (sessionNotice) {
      setError(sessionNotice);
      clearSessionNotice();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionNotice]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await login({ email, password, rememberMe });
      // Đăng nhập xong -> chuyển tới đúng trang theo role (user/teacher/admin)
      navigate(getHomePathForRole(data.role), { replace: true });
    } catch (err) {
      if (err.code === 'PASSWORD_CHANGE_REQUIRED' && err.resetToken) {
        navigate(`/reset-password?token=${encodeURIComponent(err.resetToken)}&reason=temporary`, { replace: true });
        return;
      }
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleGoogleSuccess(idToken) {
    if (googleBusy) return;
    setError('');
    setGoogleStatus('verifying');
    try {
      const data = await loginWithGoogle(idToken);
      setGoogleStatus('redirecting');
      navigate(getHomePathForRole(data.role), { replace: true });
    } catch (err) {
      setError(err.message);
      setGoogleStatus('');
    }
  }

  function handleGoogleError(message) {
    setGoogleStatus('');
    setError(message);
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit} aria-busy={formBusy}>
      <h2>{t('auth.login.title')}</h2>

      {error && <p className="auth-error">{error}</p>}

      <label>
        {t('auth.login.email')}
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          disabled={googleBusy}
          autoComplete="username"
        />
      </label>

      <label>
        {t('auth.login.password')}
        <PasswordInput
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
          disabled={googleBusy}
          autoComplete="current-password"
        />
      </label>

      <label className="auth-checkbox">
        <input
          type="checkbox"
          checked={rememberMe}
          onChange={(e) => setRememberMe(e.target.checked)}
        />
        {t('auth.login.rememberMe')}
      </label>

      <button type="submit" disabled={formBusy}>
        {submitting ? t('auth.login.submitting') : t('auth.login.submit')}
      </button>

      <p className="auth-switch" style={{ marginTop: -6 }}>
        <button type="button" className="auth-link-button" onClick={() => switchAuth('forgot')}>
          {t('auth.login.forgotPassword')}
        </button>
      </p>

      <div style={{ textAlign: 'center', margin: '4px 0', fontSize: 13, opacity: 0.7 }}>
        {t('common.or')}
      </div>

      <GoogleLoginButton
        onSuccess={handleGoogleSuccess}
        onError={handleGoogleError}
        loading={googleBusy || submitting}
        loadingText={
          googleStatus === 'redirecting'
            ? t('auth.google.redirecting')
            : googleStatus === 'verifying'
              ? t('auth.google.verifying')
              : t('auth.login.submitting')
        }
      />

      <p className="auth-switch">
        {t('auth.login.noAccount')}{' '}
        <button type="button" className="auth-link-button" onClick={() => switchAuth('register')}>
          {t('auth.login.registerNow')}
        </button>
      </p>
    </form>
  );
}
