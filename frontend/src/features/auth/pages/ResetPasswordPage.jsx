import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { resetPasswordApi } from '../auth.api';
import PasswordInput from '../../../components/common/PasswordInput';

export default function ResetPassword() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const isTemporaryPassword = searchParams.get('reason') === 'temporary';
  const navigate = useNavigate();

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');

    if (!token) {
      setError(t('auth.resetPassword.missingToken'));
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(t('auth.resetPassword.passwordMismatch'));
      return;
    }

    setSubmitting(true);
    try {
      await resetPasswordApi(token, newPassword);
      setSuccess(true);
      setTimeout(() => navigate('/login', { replace: true }), 2000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  if (success) {
    return (
      <div className="auth-form">
        <h2>{t('auth.resetPassword.successTitle')}</h2>
        <p>{t('auth.resetPassword.successBody')}</p>
      </div>
    );
  }

  return (
    <form className="auth-form" onSubmit={handleSubmit}>
      <h2>{t('auth.resetPassword.title')}</h2>

      {isTemporaryPassword && <p>{t('auth.resetPassword.temporaryPassword')}</p>}
      {error && <p className="auth-error">{error}</p>}
      {!token && <p className="auth-error">{t('auth.resetPassword.noTokenFound')}</p>}

      <label>
        {t('auth.resetPassword.newPassword')}
        <PasswordInput
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
          minLength={8}
          autoComplete="new-password"
          required
        />
      </label>

      <label>
        {t('auth.resetPassword.confirmNewPassword')}
        <PasswordInput
          value={confirmPassword}
          onChange={(e) => setConfirmPassword(e.target.value)}
          minLength={8}
          autoComplete="new-password"
          required
        />
      </label>

      <button type="submit" disabled={submitting}>
        {submitting ? t('auth.resetPassword.submitting') : t('auth.resetPassword.submit')}
      </button>

      <p className="auth-switch">
        <Link to="/login">{t('auth.resetPassword.backToLogin')}</Link>
      </p>
    </form>
  );
}
