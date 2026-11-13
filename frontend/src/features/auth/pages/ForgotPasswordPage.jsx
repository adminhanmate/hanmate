import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router-dom';
import { forgotPasswordApi, verifyForgotPasswordOtpApi, resetPasswordApi } from '../auth.api';
import PasswordInput from '../../../components/common/PasswordInput';

export default function ForgotPassword({ onSwitch }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [step, setStep] = useState('email');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  function switchToLogin() {
    if (onSwitch) onSwitch('login');
    else navigate('/login');
  }

  async function requestOtp(e) {
    e.preventDefault(); setError(''); setSubmitting(true);
    try { await forgotPasswordApi(email); setStep('otp'); }
    catch (err) { setError(err.message); }
    finally { setSubmitting(false); }
  }

  async function verifyOtp(e) {
    e.preventDefault(); setError(''); setSubmitting(true);
    try {
      const result = await verifyForgotPasswordOtpApi(email, otp);
      setResetToken(result.resetToken);
      setStep('password');
    } catch (err) { setError(err.message); }
    finally { setSubmitting(false); }
  }

  async function savePassword(e) {
    e.preventDefault(); setError('');
    if (newPassword !== confirmPassword) { setError('Mật khẩu xác nhận không khớp.'); return; }
    if (newPassword.length < 8) { setError('Mật khẩu phải có ít nhất 8 ký tự.'); return; }
    setSubmitting(true);
    try {
      await resetPasswordApi(resetToken, newPassword);
      navigate('/login', { replace: true, state: { passwordReset: true } });
    } catch (err) { setError(err.message); }
    finally { setSubmitting(false); }
  }

  return (
    <form className="auth-form" onSubmit={step === 'email' ? requestOtp : step === 'otp' ? verifyOtp : savePassword}>
      <h2>{step === 'email' ? t('auth.forgotPassword.title') : step === 'otp' ? 'Xác minh OTP' : 'Đặt mật khẩu mới'}</h2>
      {step === 'email' && <p style={{ fontSize: 14, opacity: 0.8 }}>{t('auth.forgotPassword.description')}</p>}
      {step === 'otp' && <p style={{ fontSize: 14, opacity: 0.8 }}>Nhập mã 6 chữ số được gửi tới email {email}. Mã có hiệu lực trong 5 phút.</p>}
      {error && <p className="auth-error">{error}</p>}

      {step === 'email' && <label>{t('auth.login.email')}
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
      </label>}
      {step === 'otp' && <label>Mã OTP
        <input type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={6}
          value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} required />
      </label>}
      {step === 'password' && <>
        <label>Mật khẩu mới
          <PasswordInput value={newPassword} onChange={(e) => setNewPassword(e.target.value)} minLength={8} autoComplete="new-password" required />
        </label>
        <label>Xác nhận mật khẩu mới
          <PasswordInput value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} minLength={8} autoComplete="new-password" required />
        </label>
      </>}

      <button type="submit" disabled={submitting || (step === 'otp' && otp.length !== 6)}>
        {submitting ? 'Đang xử lý...' : step === 'email' ? t('auth.forgotPassword.submit') : step === 'otp' ? 'Xác minh mã OTP' : 'Lưu mật khẩu mới'}
      </button>
      <p className="auth-switch">
        {step !== 'email' && <button type="button" className="auth-link-button" onClick={() => { setError(''); setResetToken(''); setOtp(''); setStep('email'); }}>Quay lại</button>}
        {step !== 'email' && ' · '}
        <button type="button" className="auth-link-button" onClick={switchToLogin}>{t('auth.forgotPassword.backToLogin')}</button>
      </p>
    </form>
  );
}
