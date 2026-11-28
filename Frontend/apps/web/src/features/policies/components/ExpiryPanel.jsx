import { useMemo } from 'react';
import { CalendarClock } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, EmptyState } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';

const DAY = 24 * 60 * 60 * 1000;

export function ExpiryPanel({ policies, locale }) {
  const { t } = useTranslation('policies');
  const today = new Date().toISOString().slice(0, 10);

  const rows = useMemo(
    () =>
      policies
        .filter((policy) => policy.reviewDue && policy.status !== 'archived')
        .map((policy) => {
          const diff = (Date.parse(policy.reviewDue) - Date.parse(today)) / DAY;
          return { ...policy, state: diff < 0 ? 'expired' : diff <= 60 ? 'soon' : 'ok' };
        })
        .sort((a, b) => a.reviewDue.localeCompare(b.reviewDue)),
    [policies, today],
  );

  return (
    <div className="grid gap-4">
      <p className="text-text-muted text-sm">{t('expiry.hint')}</p>
      {rows.length === 0 ? (
        <EmptyState icon={<CalendarClock aria-hidden="true" size={20} />} title={t('expiry.emptyTitle')} body={t('expiry.emptyBody')} />
      ) : (
        <div className="border-border overflow-x-auto rounded-card border">
          <table className="w-full min-w-[36rem] border-collapse text-sm">
            <caption className="sr-only">{t('expiry.title')}</caption>
            <thead>
              <tr className="border-border bg-surface-sunken border-b">
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('expiry.policy')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('expiry.version')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('expiry.reviewDue')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('expiry.state')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((policy) => (
                <tr key={policy.id} className="border-border border-b last:border-0">
                  <th scope="row" className="px-4 py-2.5 text-left font-normal">{policy.title}</th>
                  <td className="px-4 py-2.5">{policy.version}</td>
                  <td className="px-4 py-2.5">{formatDateAd(new Date(policy.reviewDue), { locale })}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={policy.state === 'expired' ? 'danger' : policy.state === 'soon' ? 'warning' : 'success'}>
                      {t(`expiry.states.${policy.state}`)}
                    </Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
