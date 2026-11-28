import { useState } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ErrorState, Input, Skeleton } from '@swams/ui';
import { formatDateAd, formatMoney } from '@swams/i18n';
import { useOrgCompensation, useStructures } from '../hooks/usePayroll.js';

/** HR's salary register: assignment, structure and basic pay (org scope only). */
export function EmployeesTab() {
  const { t, i18n } = useTranslation('payroll');
  const [query, setQuery] = useState('');
  const compensation = useOrgCompensation();
  const structures = useStructures();
  const locale = i18n.language === 'ne' ? 'ne' : 'en';

  if (compensation.isLoading) return <Skeleton block className="h-64 rounded-card" />;
  if (compensation.error) {
    return (
      <ErrorState
        message={compensation.error.message}
        requestId={compensation.error.requestId}
        onRetry={compensation.refetch}
      />
    );
  }

  const q = query.trim().toLowerCase();
  const rows = compensation.rows.filter(
    (row) => !q || row.employee.name.toLowerCase().includes(q),
  );
  const structureName = (id) => structures.rows.find((row) => row.id === id)?.name ?? '—';

  return (
    <div className="grid gap-4">
      <label className="grid max-w-[20rem] gap-1">
        <span className="text-text-muted text-xs font-medium">{t('compensation.search')}</span>
        <span className="relative">
          <Search
            aria-hidden="true"
            size={15}
            className="text-text-faint pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('compensation.searchPlaceholder')}
            className="pl-9"
          />
        </span>
      </label>

      <div className="border-border overflow-x-auto rounded-card border">
        <table className="w-full min-w-[40rem] border-collapse text-sm">
          <caption className="sr-only">{t('compensation.title')}</caption>
          <thead>
            <tr className="bg-surface-sunken border-border border-b">
              {['employee', 'structure', 'basic', 'payGroup', 'effectiveFrom'].map((key) => (
                <th key={key} scope="col" className="text-text-muted px-4 py-2.5 text-left font-medium">
                  {t(`compensation.col.${key}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.employee.id} className="border-border border-b last:border-0">
                <th scope="row" className="px-4 py-3 text-left font-normal">
                  {row.employee.name}
                </th>
                <td className="px-4 py-3">{structureName(row.structureId)}</td>
                <td className="tabular px-4 py-3">{formatMoney(row.basic, { locale })}</td>
                <td className="px-4 py-3">{t(`compensation.groups.${row.payGroupId}`, { defaultValue: row.payGroupId })}</td>
                <td className="tabular px-4 py-3">
                  {formatDateAd(new Date(row.effectiveFrom), { locale })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {rows.length === 0 ? <p className="text-text-muted text-sm">{t('compensation.empty')}</p> : null}

      <section className="bg-surface border-border rounded-card border p-4">
        <h3 className="text-text-faint mb-2 text-xs font-semibold uppercase tracking-wide">
          {t('compensation.history')}
        </h3>
        {compensation.history.length === 0 ? (
          <p className="text-text-muted text-sm">{t('compensation.historyEmpty')}</p>
        ) : (
          <ul className="divide-border divide-y text-sm">
            {compensation.history.map((entry) => (
              <li key={entry.id} className="py-2">
                <p className="font-medium">
                  {entry.employee.name}
                  {' \u00b7 '}
                  {formatMoney(entry.from, { locale })}
                  {' \u2192 '}
                  {formatMoney(entry.to, { locale })}
                </p>
                <p className="text-text-faint text-xs">
                  {formatDateAd(new Date(entry.date), { locale })}
                  {' \u2014 '}
                  {entry.reason}
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>
      <p className="text-text-faint text-xs">{t('compensation.sampleNote')}</p>
    </div>
  );
}
