import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { formatDateAd, formatMoney } from '@swams/i18n';
import { useOrgCompensation } from '../../payroll/index.js';

/**
 * Compensation tab. The API decides whether this session may read org salary
 * data (`payroll.manage` / org scope); the component trusts that decision and
 * never falls back to a fixture when it is denied.
 */
export function ProfileCompensation({ person, access }) {
  const { t, i18n } = useTranslation('people');
  const enabled = Boolean(access?.canSeeCompensation);
  const { rows, history, isLoading, error } = useOrgCompensation({ enabled });

  if (!enabled) {
    return (
      <div className="bg-surface border-border rounded-card border p-4">
        <p className="text-text-muted text-sm">{t('profile.compensation.denied')}</p>
        <Link className="text-primary mt-2 inline-block text-sm underline" to="/payroll">
          {t('profile.compensation.openPayroll')}
        </Link>
      </div>
    );
  }

  if (isLoading) return <p className="text-text-muted text-sm">{t('state.loading', { ns: 'common' })}</p>;
  if (error) {
    return (
      <p role="alert" className="text-danger-text text-sm">
        {error.message}
      </p>
    );
  }

  const row = rows.find((entry) => entry.employee.id === person.id);
  const historyRows = history.filter((entry) => entry.employeeId === person.id);
  const locale = i18n.language === 'ne' ? 'ne' : 'en';

  if (!row) {
    return <p className="text-text-muted text-sm">{t('profile.compensation.empty')}</p>;
  }

  return (
    <div className="grid gap-4">
      <div className="bg-surface border-border rounded-card border p-4">
        <h3 className="text-text-faint mb-3 text-xs font-semibold uppercase tracking-wide">
          {t('profile.compensation.current')}
        </h3>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-text-faint text-xs">{t('profile.compensation.basic')}</dt>
            <dd className="font-medium">{formatMoney(row.basic, { locale })}</dd>
          </div>
          <div>
            <dt className="text-text-faint text-xs">{t('profile.compensation.effective')}</dt>
            <dd>{formatDateAd(new Date(row.effectiveFrom), { locale })}</dd>
          </div>
        </dl>
        <p className="text-text-faint mt-3 text-xs">{t('profile.compensation.sampleNote')}</p>
      </div>

      <div className="bg-surface border-border rounded-card border p-4">
        <h3 className="text-text-faint mb-2 text-xs font-semibold uppercase tracking-wide">
          {t('profile.compensation.history')}
        </h3>
        {historyRows.length === 0 ? (
          <p className="text-text-muted text-sm">{t('profile.compensation.noHistory')}</p>
        ) : (
          <ul className="divide-border divide-y">
            {historyRows.map((entry) => (
              <li key={entry.id} className="py-2 text-sm">
                <p>
                  {formatDateAd(new Date(entry.createdAt), { locale })}
                  {' \u2014 '}
                  {formatMoney(entry.from, { locale })}
                  {' \u2192 '}
                  {formatMoney(entry.to, { locale })}
                </p>
                <p className="text-text-faint text-xs">{entry.reason}</p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
