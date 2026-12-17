import { useState } from 'react';
import { AlertTriangle, CheckCircle2, PlayCircle } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, ErrorState, Skeleton, Textarea } from '@swams/ui';
import { formatDateAd, formatMoney } from '@swams/i18n';
import {
  useCreatePayRun,
  usePayPeriods,
  usePayRun,
  useResolveException,
  useTransitionPayRun,
} from '../hooks/usePayroll.js';
import { usePeriodLabel } from '../hooks/usePeriodLabel.js';

/** Pay-day dates arrive as `YYYY-MM-DD`; anything else is printed as sent. */
function formatPayDate(value, locale) {
  const date = new Date(`${value}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : formatDateAd(date, { locale });
}

const STAGES = ['draft', 'inputs', 'review', 'approval', 'finalize', 'publish'];
const NEXT = {
  draft: 'collect',
  inputs: 'startReview',
  review: 'sendApproval',
  approval: 'approve',
  finalize: 'publish',
};

/** The pay run: one stage at a time, guarded exactly as the mock API guards it. */
export function ProcessingTab({ canManage }) {
  const { t, i18n } = useTranslation('payroll');
  const periods = usePayPeriods();
  const [periodId, setPeriodId] = useState('');
  const [note, setNote] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const activePeriod =
    periods.rows.find((row) => row.id === periodId) ??
    periods.rows.find((row) => row.status === 'open') ??
    periods.rows[0];
  const run = usePayRun(activePeriod?.id);
  const createRun = useCreatePayRun();
  const transition = useTransitionPayRun();
  const resolve = useResolveException();
  const locale = i18n.language === 'ne' ? 'ne' : 'en';
  const periodLabel = usePeriodLabel();
  const dateLocale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  if (periods.isLoading || run.isLoading) {
    return <Skeleton block className="h-64 rounded-card" />;
  }
  if (periods.error || run.error) {
    const error = periods.error ?? run.error;
    return <ErrorState message={error.message} requestId={error.requestId} onRetry={run.refetch} />;
  }

  const action = run.run ? NEXT[run.run.stage] : null;
  const needsNote = action === 'approve';
  const needsConfirm = action === 'publish';
  const noteMissing = needsNote && note.trim().length === 0;
  const confirmMissing = needsConfirm && !confirmed;

  const advance = () => {
    if (!action || noteMissing || confirmMissing || transition.isPending) return;
    setFeedback(null);
    transition.mutate(
      { action, note: note.trim(), confirm: confirmed },
      {
        onSuccess: () => {
          setNote('');
          setConfirmed(false);
          setFeedback(t('processing.advanced'));
        },
        onError: (error) => setFeedback(error.message),
      },
    );
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1">
          <span className="text-text-muted text-xs font-medium">{t('period.label')}</span>
          <select
            className="border-border bg-surface text-text rounded-input h-10 border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow"
            value={activePeriod?.id ?? ''}
            onChange={(event) => setPeriodId(event.target.value)}
          >
            {periods.rows.map((period) => (
              <option key={period.id} value={period.id}>
                {periodLabel(period, period.id)}
                {' \u2014 '}
                {t(`period.status.${period.status}`)}
              </option>
            ))}
          </select>
        </label>
        {activePeriod ? (
          <p className="text-text-faint text-xs whitespace-nowrap">
            {t('period.payDate', { date: formatPayDate(activePeriod.payDate, dateLocale) })}
          </p>
        ) : null}
      </div>

      {!run.run ? (
        <div className="grid gap-3">
          <EmptyState
            icon={<PlayCircle aria-hidden="true" size={20} />}
            title={t('processing.noRunTitle')}
            body={t('processing.noRunBody')}
            action={
              canManage && activePeriod?.status === 'open' ? (
                <Button
                  size="sm"
                  loading={createRun.isPending}
                  onClick={() =>
                    createRun.mutate(
                      { periodId: activePeriod.id },
                      { onError: (error) => setFeedback(error.message) },
                    )
                  }
                >
                  {t('processing.startDraft')}
                </Button>
              ) : (
                <p className="text-text-muted text-xs">{t('workspace.readOnly')}</p>
              )
            }
          />
          {feedback ? (
            <p role="alert" className="text-danger-text text-sm">
              {feedback}
            </p>
          ) : null}
        </div>
      ) : (
        <>
          <section aria-labelledby="run-steps" className="bg-surface border-border rounded-card border p-4">
            <h3 id="run-steps" className="text-text-faint mb-3 text-xs font-semibold uppercase tracking-wide">
              {t('workflow.title', { period: periodLabel(activePeriod) })}
            </h3>
            <ol className="grid gap-2 sm:grid-cols-3 xl:grid-cols-6">
              {STAGES.map((stage, index) => {
                const currentIndex = STAGES.indexOf(run.run.stage);
                const state = index < currentIndex ? 'done' : index === currentIndex ? 'current' : 'todo';
                return (
                  <li
                    key={stage}
                    className={`rounded-input border px-2.5 py-2 text-xs ${
                      state === 'current'
                        ? 'border-primary bg-primary-soft text-primary font-semibold'
                        : state === 'done'
                          ? 'border-success/40 bg-success-soft text-success-text'
                          : 'border-border text-text-faint'
                    }`}
                  >
                    <span className="block text-xs uppercase tracking-wide">
                      {t(`workflow.state.${state}`)}
                    </span>
                    {t(`workflow.stageNames.${stage}`)}
                  </li>
                );
              })}
            </ol>
          </section>

          <section aria-labelledby="run-totals" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
            <h3 id="run-totals" className="sr-only">
              {t('totals.heading')}
            </h3>
            {[
              ['headcount', run.run.totals.headcount, false],
              ['gross', run.run.totals.gross, true],
              ['deductions', run.run.totals.deductions, true],
              ['net', run.run.totals.net, true],
              ['employer', run.run.totals.employerContributions, true],
            ].map(([key, value, money]) => (
              <div key={key} className="bg-surface border-border rounded-card border p-4">
                <p className="text-text-faint text-xs">{t(`totals.${key}`)}</p>
                <p className="mt-1 text-lg font-semibold">
                  {money ? formatMoney(value, { locale }) : value}
                </p>
              </div>
            ))}
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <section aria-labelledby="run-exceptions" className="bg-surface border-border rounded-card border p-4">
              <h3 id="run-exceptions" className="text-text-faint mb-2 text-xs font-semibold uppercase tracking-wide">
                {t('exceptions.heading')}
              </h3>
              {run.run.exceptions.length === 0 ? (
                <p className="text-success-text flex items-center gap-2 text-sm">
                  <CheckCircle2 aria-hidden="true" size={16} /> {t('exceptions.none')}
                </p>
              ) : (
                <ul className="grid gap-2">
                  {run.run.exceptions.map((exception) => (
                    <li key={exception.id} className="border-warning/40 bg-warning-soft rounded-input border p-3">
                      <p className="flex items-start gap-2 text-sm">
                        <AlertTriangle aria-hidden="true" size={15} className="mt-0.5 shrink-0" />
                        <span>
                          <strong>{exception.employee.name}</strong>
                          {' \u2014 '}
                          {exception.message}
                        </span>
                      </p>
                      {canManage ? (
                        <Button
                          size="sm"
                          variant="secondary"
                          className="mt-2"
                          loading={resolve.isPending}
                          onClick={() => resolve.mutate(exception.id)}
                        >
                          {t('exceptions.resolve')}
                        </Button>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section aria-labelledby="run-audit" className="bg-surface border-border rounded-card border p-4">
              <h3 id="run-audit" className="text-text-faint mb-2 text-xs font-semibold uppercase tracking-wide">
                {t('audit.heading')}
              </h3>
              {run.history.length === 0 ? (
                <p className="text-text-muted text-sm">{t('audit.empty')}</p>
              ) : (
                <ul className="divide-border divide-y text-sm">
                  {run.history.map((entry) => (
                    <li key={entry.id} className="py-2">
                      <p className="font-medium">
                        {entry.actor?.name ?? '\u2014'}
                        {' \u00b7 '}
                        {t(`workflow.stageNames.${entry.stage}`)}
                      </p>
                      <p className="text-text-faint text-xs">
                        {new Date(entry.at).toLocaleString(locale)}
                        {' \u2014 '}
                        {entry.note}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          {canManage && action ? (
            <section className="bg-surface border-border grid gap-3 rounded-card border p-4">
              <h3 className="text-text-faint text-xs font-semibold uppercase tracking-wide">
                {t('approvals.heading')}
              </h3>
              {needsNote ? (
                <label className="grid gap-1">
                  <span className="text-text-muted text-xs">{t('approvals.note')}</span>
                  <Textarea
                    rows={2}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder={t('approvals.notePlaceholder')}
                  />
                  {noteMissing ? (
                    <span className="text-text-muted text-xs">{t('approvals.noteRequired')}</span>
                  ) : null}
                </label>
              ) : null}
              {needsConfirm ? (
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={confirmed}
                    onChange={(event) => setConfirmed(event.target.checked)}
                    className="accent-primary mt-1"
                  />
                  <span>
                    {t('approvals.publishConfirm')} {t('approvals.publishBody', { count: run.run.totals.headcount })}
                  </span>
                </label>
              ) : null}
              <div>
                <Button
                  size="sm"
                  disabled={noteMissing || confirmMissing || transition.isPending}
                  loading={transition.isPending}
                  onClick={advance}
                >
                  {t(`actions.${action}`)}
                </Button>
              </div>
              {feedback ? (
                <p role="status" className="text-text-muted text-sm">
                  {feedback}
                </p>
              ) : null}
            </section>
          ) : (
            <p className="text-text-muted text-sm">{t('workspace.readOnly')}</p>
          )}
        </>
      )}
    </div>
  );
}
