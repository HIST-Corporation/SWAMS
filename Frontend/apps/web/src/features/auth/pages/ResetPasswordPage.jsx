import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Button, FormField, Input } from '@swams/ui';
import { resetPassword } from '../../../lib/authApi.js';

/**
 * `/reset-password` — the set-password step from a one-time setup link. A new
 * employee gets the link from HR after their record is created; the same page
 * serves a normal reset email. Public: the employee is not signed in.
 *
 * The page is a plain form (idle or done), so it stays on `useState`.
 */
export function ResetPasswordPage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const token = params.get('token') ?? '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);

  const onSubmit = (event) => {
    event.preventDefault();
    if (saving) return;
    if (password.length < 8) {
      setError('auth.error.weakPassword');
      return;
    }
    if (password !== confirm) {
      setError('auth.resetMismatch');
      return;
    }
    setError(null);
    setSaving(true);
    resetPassword({ token, password })
      .then(() => setDone(true))
      .catch((failure) => setError(failure.message || 'auth.error.resetFailed'))
      .finally(() => setSaving(false));
  };

  return (
    <main className="mx-auto grid min-h-screen max-w-md content-center gap-6 p-6">
      <div className="bg-surface border-border rounded-card grid gap-4 border p-6">
        <h1 className="text-lg">{t('auth.resetTitle')}</h1>

        {!token ? (
          <p role="alert" className="text-sm">
            {t('auth.resetMissingToken')}
          </p>
        ) : done ? (
          <div className="grid gap-4" role="status">
            <p className="text-sm font-semibold">{t('auth.resetDoneTitle')}</p>
            <p className="text-text-muted text-sm">{t('auth.resetDone')}</p>
            <Button type="button" onClick={() => navigate('/login')}>
              {t('auth.backToSignIn')}
            </Button>
          </div>
        ) : (
          <form onSubmit={onSubmit} noValidate className="grid gap-4" aria-busy={saving}>
            <p className="text-text-muted text-sm">{t('auth.resetSubtitle')}</p>

            <FormField label={t('auth.newPassword')} required>
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  name="password"
                  type="password"
                  autoComplete="new-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              )}
            </FormField>

            <FormField label={t('auth.confirmPassword')} required>
              {({ id, describedBy }) => (
                <Input
                  id={id}
                  aria-describedby={describedBy}
                  name="confirmPassword"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                />
              )}
            </FormField>

            {error ? (
              <p
                role="alert"
                className="bg-danger-soft text-danger-text border-danger rounded-input border px-3 py-2 text-sm"
              >
                {error.startsWith('auth.') ? t(error) : error}
              </p>
            ) : null}

            <Button type="submit" disabled={saving} loading={saving}>
              {saving ? t('auth.resetSaving') : t('auth.resetSubmit')}
            </Button>
          </form>
        )}

        <Link className="text-primary text-sm underline" to="/login">
          {t('auth.backToSignIn')}
        </Link>
      </div>
    </main>
  );
}
