import { useState } from 'react';
import { CalendarPlus, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, EmptyState, ErrorState, Input, Skeleton } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { useCreateCycle, useUpdateCycle } from '../hooks/usePerformance.js';

const TONES = { draft: 'neutral', active: 'info', closed: 'success' };
const EMPTY = { name: '', start: '', end: '', reviewDue: '' };

export function CyclesPanel({ cycles, isLoading, error, refetch, locale }) {
  const { t } = useTranslation('performance');
  const create = useCreateCycle();
  const update = useUpdateCycle();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);

  const set = (key) => (event) => setValues((v) => ({ ...v, [key]: event.target.value }));

  const submit = (event) => {
    event.preventDefault();
    const next = {};
    if (!values.name.trim()) next.name = t('cycles.errors.name');
    if (!values.start || !values.end || !values.reviewDue) next.dates = t('cycles.errors.dates');
    if (values.start && values.end && values.start > values.end) next.period = t('cycles.errors.period');
    if (values.end && values.reviewDue && values.end > values.reviewDue) {
      next.period = t('cycles.errors.period');
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setFeedback(null);
    create.mutate(
      { ...values, name: values.name.trim() },
      {
        onSuccess: () => {
          setValues(EMPTY);
          setOpen(false);
          setFeedback({ tone: 'success', text: t('cycles.created') });
        },
        onError: (err) => setFeedback({ tone: 'error', text: err.message }),
      },
    );
  };

  const advance = (cycle, status) => {
    setFeedback(null);
    update.mutate(
      { id: cycle.id, status },
      {
        onSuccess: () => setFeedback({ tone: 'success', text: t('cycles.updated') }),
        onError: (err) =>
          setFeedback({
            tone: 'error',
            text: err.code === 'reviews_open' ? t('cycles.closeBlocked') : err.message,
          }),
      },
    );
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-text-muted text-sm">{t('tabs.cycles')}</p>
        <Button size="sm" onClick={() => setOpen((v) => !v)}>
          <Plus aria-hidden="true" size={15} strokeWidth={1.75} />
          {t('cycles.add')}
        </Button>
      </div>

      {feedback ? (
        <p role={feedback.tone === 'error' ? 'alert' : 'status'} className={feedback.tone === 'error' ? 'text-danger-text text-sm' : 'text-success-text text-sm'}>
          {feedback.text}
        </p>
      ) : null}

      {open ? (
        <form onSubmit={submit} noValidate className="border-border bg-surface grid gap-3 rounded-card border p-4 md:grid-cols-2 xl:grid-cols-5">
          <label className="grid gap-1 md:col-span-2 xl:col-span-1">
            <span className="text-text-muted text-xs font-medium">{t('cycles.name')}</span>
            <Input value={values.name} onChange={set('name')} invalid={Boolean(errors.name)} />
            {errors.name ? <span className="text-danger-text text-xs">{errors.name}</span> : null}
          </label>
          {['start', 'end', 'reviewDue'].map((key) => (
            <label key={key} className="grid gap-1">
              <span className="text-text-muted text-xs font-medium">{t(`cycles.${key}`)}</span>
              <Input type="date" value={values[key]} onChange={set(key)} />
            </label>
          ))}
          <div className="flex items-end gap-2">
            <Button type="submit" size="sm" loading={create.isPending}>{t('cycles.save')}</Button>
            <Button type="button" size="sm" variant="quiet" onClick={() => setOpen(false)}>{t('cycles.cancel')}</Button>
          </div>
          {errors.dates || errors.period ? (
            <p role="alert" className="text-danger-text text-xs md:col-span-2 xl:col-span-5">
              {errors.dates ?? errors.period}
            </p>
          ) : null}
        </form>
      ) : null}

      {isLoading ? <Skeleton block className="h-40 rounded-card" /> : null}
      {error ? <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} /> : null}
      {!isLoading && !error && cycles.length === 0 ? (
        <EmptyState icon={<CalendarPlus aria-hidden="true" size={20} />} title={t('cycles.emptyTitle')} body={t('cycles.emptyBody')} />
      ) : null}

      {cycles.length > 0 ? (
        <div className="border-border overflow-x-auto rounded-card border">
          <table className="w-full min-w-[44rem] border-collapse text-sm">
            <caption className="sr-only">{t('tabs.cycles')}</caption>
            <thead>
              <tr className="border-border bg-surface-sunken border-b">
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('cycles.name')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('cycles.status')}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">{t('cycles.participants')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('cycles.reviewDue')}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">{t('cycles.close')}</th>
              </tr>
            </thead>
            <tbody>
              {cycles.map((cycle) => (
                <tr key={cycle.id} className="border-border border-b last:border-0">
                  <th scope="row" className="px-4 py-2.5 text-left font-normal">
                    <span className="block font-medium">{cycle.name}</span>
                    <span className="text-text-faint text-xs">
                      {formatDateAd(new Date(cycle.start), { locale })}
                      {' – '}
                      {formatDateAd(new Date(cycle.end), { locale })}
                    </span>
                  </th>
                  <td className="px-4 py-2.5">
                    <Badge tone={TONES[cycle.status]}>{t(`cycles.status.${cycle.status}`)}</Badge>
                  </td>
                  <td className="tabular px-4 py-2.5 text-right">{cycle.participants}</td>
                  <td className="px-4 py-2.5">{formatDateAd(new Date(cycle.reviewDue), { locale })}</td>
                  <td className="px-4 py-2.5 text-right">
                    {cycle.status === 'draft' ? (
                      <Button size="sm" variant="secondary" disabled={update.isPending} onClick={() => advance(cycle, 'active')}>
                        {t('cycles.activate')}
                      </Button>
                    ) : null}
                    {cycle.status === 'active' ? (
                      <Button size="sm" variant="quiet" disabled={update.isPending} onClick={() => advance(cycle, 'closed')}>
                        {t('cycles.close')}
                      </Button>
                    ) : null}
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
