import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { requestRegistrationOtpApi, verifyRegistrationOtpApi } from '../auth.api';
import PasswordInput from '../../../components/common/PasswordInput';

export default function Register({ onSwitch }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [step, setStep] = useState('details');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function switchToLogin() {
    if (onSwitch) onSwitch('login');
    else navigate('/login');
  }

  async function handleRequestOtp(e) {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) { setError(t('auth.register.passwordMismatch')); return; }
    if (password.length < 8) { setError('Mật khẩu phải có ít nhất 8 ký tự.'); return; }
    setSubmitting(true);
    try {
      await requestRegistrationOtpApi({ fullName, email, password });
      setStep('otp');
    } catch (err) { setError(err.message); }
    finally { setSubmitting(false); }
  }

  async function handleVerifyOtp(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await verifyRegistrationOtpApi(email, otp);
      navigate('/login', { replace: true, state: { registered: true } });
    } catch (err) { setError(err.message); }
    finally { setSubmitting(false); }
  }

  if (step === 'otp') {
    return (
      <form className="auth-form" onSubmit={handleVerifyOtp} aria-busy={submitting}>
        <h2>Xác minh email</h2>
        <p>Mã OTP gồm 6 chữ số đã được gửi tới <b>{email}</b>. Mã có hiệu lực trong 5 phút.</p>
        {error && <p className="auth-error">{error}</p>}
        <label>Mã OTP
          <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
            value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} disabled={submitting} required />
        </label>
        <button type="submit" disabled={submitting || otp.length !== 6}>
          {submitting && <span className="auth-spinner" aria-hidden="true" />}
          {submitting ? 'Đang xác minh...' : 'Xác minh và tạo tài khoản'}
        </button>
        {submitting && <p className="auth-status" role="status">{t('auth.register.verifyingOtpHint')}</p>}
        <p className="auth-switch"><button type="button" className="auth-link-button" onClick={() => setStep('details')} disabled={submitting}>Quay lại</button></p>
      </form>
    );
  }

  return (
    <form className="auth-form" onSubmit={handleRequestOtp} aria-busy={submitting}>
      <h2>{t('auth.register.title')}</h2>
      {error && <p className="auth-error">{error}</p>}
      <label>{t('auth.register.fullName')}
        <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} maxLength={150} disabled={submitting} required />
      </label>
      <label>{t('auth.register.email')}
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={submitting} required />
      </label>
      <label>{t('auth.register.password')}
        <PasswordInput value={password} onChange={(e) => setPassword(e.target.value)} minLength={8} autoComplete="new-password" disabled={submitting} required />
      </label>
      <label>{t('auth.register.confirmPassword')}
        <PasswordInput value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} autoComplete="new-password" disabled={submitting} required />
      </label>
      <button type="submit" disabled={submitting}>
        {submitting && <span className="auth-spinner" aria-hidden="true" />}
        {submitting ? 'Đang gửi OTP...' : 'Gửi mã xác minh'}
      </button>
      {submitting && <p className="auth-status" role="status">{t('auth.register.sendingOtpHint')}</p>}
      <p className="auth-switch">{t('auth.register.haveAccount')}{' '}
        <button type="button" className="auth-link-button" onClick={switchToLogin} disabled={submitting}>{t('auth.register.loginNow')}</button>
      </p>
    </form>
  );
}
