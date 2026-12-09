import { useMemo, useState } from 'react';
import { Download, ScrollText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, ErrorState, Skeleton } from '@swams/ui';
import { formatDateAd, formatMonthYear } from '@swams/i18n';
import { csvCell } from '../../../lib/csv.js';
import { triggerBlobDownload } from '../../../lib/download.js';
import { usePayPeriods, usePayRun } from '../hooks/usePayroll.js';

const STAGES = ['draft', 'inputs', 'review', 'approval', 'finalize', 'publish'];

function periodOfRun(runId) {
  const match = String(runId ?? '').match(/(\d{4})_(\d{2})/);
  return match ? `${match[1]}-${match[2]}` : '—';
}

/**
 * Payroll audit — the workflow trail the mock already records. It is a record
 * of actions in this demo, not evidence of a bank transfer or disbursement.
 */
export function AuditTab() {
  const { t, i18n } = useTranslation('payroll');
  const { history, run, isLoading, error, refetch } = usePayRun();
  const periods = usePayPeriods();
  const [stage, setStage] = useState('');
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  const rows = useMemo(
    () => history.filter((entry) => !stage || entry.stage === stage),
    [history, stage],
  );

  /** The API sends an English label, so the month is printed from the period's own start. */
  const periodName = (period, fallbackId) =>
    period?.start ? formatMonthYear(new Date(period.start), { locale }) : (period?.label ?? fallbackId);

  const periodLabel = (runId) => {
    const id = periodOfRun(runId);
    return periodName(
      periods.rows.find((period) => period.id === id),
      id,
    );
  };

  const onExport = () => {
    if (rows.length === 0) return;
    const columns = ['period', 'stage', 'actor', 'note', 'at'];
    const lines = [
      columns.join(','),
      ...rows.map((entry) =>
        [
          periodLabel(entry.runId),
          entry.stage,
          entry.actor?.name ?? '',
          entry.note ?? '',
          entry.at,
        ]
          .map(csvCell)
          .join(','),
      ),
    ].join('\r\n');
    triggerBlobDownload(
      new Blob([lines], { type: 'text/csv;charset=utf-8' }),
      `swams-payroll-audit-${new Date().toISOString().slice(0, 10)}.csv`,
    );
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1">
          <span className="text-text-muted text-xs font-medium">{t('auditTab.stage')}</span>
          <select
            value={stage}
            onChange={(event) => setStage(event.target.value)}
            className="border-border bg-surface rounded-input h-10 border px-3 text-sm"
          >
            <option value="">{t('auditTab.allStages')}</option>
            {STAGES.map((key) => (
              <option key={key} value={key}>{t(`workflow.stageNames.${key}`)}</option>
            ))}
          </select>
        </label>
        <Button size="sm" variant="secondary" onClick={onExport} disabled={rows.length === 0}>
          <Download aria-hidden="true" size={15} strokeWidth={1.75} />
          {t('auditTab.export')}
        </Button>
      </div>

      <p className="text-text-muted text-sm">{t('auditTab.hint')}</p>
      {run ? (
        <p className="text-text-faint text-xs">
          {t('auditTab.current', {
            period: periodName(
              periods.rows.find((period) => period.id === run.periodId),
              run.periodId,
            ),
            stage: t(`workflow.stageNames.${run.stage}`),
          })}
        </p>
      ) : null}

      {isLoading ? <Skeleton block className="h-40 rounded-card" /> : null}
      {error ? <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} /> : null}
      {!isLoading && !error && rows.length === 0 ? (
        <EmptyState icon={<ScrollText aria-hidden="true" size={20} />} title={t('auditTab.emptyTitle')} body={t('auditTab.emptyBody')} />
      ) : null}

      {rows.length > 0 ? (
        <div className="border-border relative min-w-0 overflow-x-auto rounded-card border">
          <table className="w-full min-w-[44rem] border-collapse text-sm">
            <caption className="sr-only">{t('auditTab.title')}</caption>
            <thead>
              <tr className="border-border bg-surface-sunken border-b">
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('auditTab.period')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('auditTab.stage')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('auditTab.actor')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('auditTab.note')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('auditTab.when')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((entry) => (
                <tr key={entry.id} className="border-border border-b align-top last:border-0">
                  <th scope="row" className="px-4 py-2.5 text-left font-normal whitespace-nowrap">
                    {periodLabel(entry.runId)}
                  </th>
                  <td className="px-4 py-2.5">{t(`workflow.stageNames.${entry.stage}`)}</td>
                  <td className="px-4 py-2.5">{entry.actor?.name ?? '—'}</td>
                  <td className="text-text-muted max-w-[24rem] px-4 py-2.5">{entry.note}</td>
                  <td className="px-4 py-2.5">
                    {formatDateAd(new Date(entry.at), { locale })}
                    <span className="text-text-faint block text-xs">
                      {new Date(entry.at).toLocaleTimeString(locale)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
