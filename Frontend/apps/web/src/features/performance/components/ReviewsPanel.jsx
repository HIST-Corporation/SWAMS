import { useState } from 'react';
import { ClipboardList, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, EmptyState, ErrorState, Skeleton, Textarea } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { useCancelReview, useCreateReview } from '../hooks/usePerformance.js';

const TONES = { pending: 'warning', in_progress: 'info', completed: 'success', cancelled: 'neutral' };
const EMPTY = { employeeId: '', cycleId: '', managerId: '' };

export function ReviewsPanel({ reviews, cycles, employees, isLoading, error, refetch, locale }) {
  const { t } = useTranslation('performance');
  const create = useCreateReview();
  const cancel = useCancelReview();
  const [cycleFilter, setCycleFilter] = useState('');
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [cancelling, setCancelling] = useState(null);
  const [reason, setReason] = useState('');

  const rows = reviews.filter((review) => !cycleFilter || review.cycleId === cycleFilter);
  const set = (key) => (event) => setValues((v) => ({ ...v, [key]: event.target.value }));

  const submit = (event) => {
    event.preventDefault();
    const next = {};
    if (!values.employeeId) next.employee = t('reviews.errors.employee');
    if (!values.cycleId) next.cycle = t('reviews.errors.cycle');
    if (!values.managerId) next.manager = t('reviews.errors.manager');
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    const employee = employees.find((person) => person.id === values.employeeId);
    const manager = employees.find((person) => person.id === values.managerId);
    setFeedback(null);
    create.mutate(
      {
        employeeId: values.employeeId,
        employeeName: employee?.name,
        cycleId: values.cycleId,
        managerId: values.managerId,
        managerName: manager?.name,
      },
      {
        onSuccess: () => {
          setValues(EMPTY);
          setOpen(false);
          setFeedback({ tone: 'success', text: t('reviews.saved') });
        },
        onError: (err) =>
          setFeedback({
            tone: 'error',
            text: err.code === 'review_exists' ? t('reviews.errors.duplicate') : err.message,
          }),
      },
    );
  };

  const confirmCancel = (review) => {
    if (!reason.trim()) {
      setFeedback({ tone: 'error', text: t('reviews.errors.reason') });
      return;
    }
    setFeedback(null);
    cancel.mutate(
      { id: review.id, reason: reason.trim() },
      {
        onSuccess: () => {
          setCancelling(null);
          setReason('');
          setFeedback({ tone: 'success', text: t('reviews.cancelled') });
        },
        onError: (err) => setFeedback({ tone: 'error', text: err.message }),
      },
    );
  };

  return (
    <div className="grid gap-4">
      <p className="text-text-muted text-sm">{t('reviews.managerNote')}</p>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1">
          <span className="text-text-muted text-xs font-medium">{t('reviews.cycle')}</span>
          <select
            value={cycleFilter}
            onChange={(event) => setCycleFilter(event.target.value)}
            className="border-border bg-surface rounded-input h-10 border px-3 text-sm"
          >
            <option value="">{t('goals.allCycles')}</option>
            {cycles.map((cycle) => (
              <option key={cycle.id} value={cycle.id}>{cycle.name}</option>
            ))}
          </select>
        </label>
        <Button size="sm" onClick={() => setOpen((v) => !v)}>
          <Plus aria-hidden="true" size={15} strokeWidth={1.75} />
          {t('reviews.assign')}
        </Button>
      </div>

      {feedback ? (
        <p role={feedback.tone === 'error' ? 'alert' : 'status'} className={feedback.tone === 'error' ? 'text-danger-text text-sm' : 'text-success-text text-sm'}>
          {feedback.text}
        </p>
      ) : null}

      {open ? (
        <form onSubmit={submit} noValidate className="border-border bg-surface grid gap-3 rounded-card border p-4 md:grid-cols-2 xl:grid-cols-4">
          {[
            ['employee', 'employeeId', 'chooseEmployee'],
            ['cycle', 'cycleId', 'chooseCycle'],
            ['manager', 'managerId', 'chooseManager'],
          ].map(([label, key, placeholder]) => {
            const options = key === 'cycleId' ? cycles : employees;
            return (
              <label key={key} className="grid gap-1">
                <span className="text-text-muted text-xs font-medium">{t(`reviews.${label}`)}</span>
                <select value={values[key]} onChange={set(key)} className="border-border bg-surface rounded-input h-10 border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow">
                  <option value="">{t(`reviews.${placeholder}`)}</option>
                  {options.map((option) => (
                    <option key={option.id} value={option.id}>{option.name}</option>
                  ))}
                </select>
              </label>
            );
          })}
          <div className="flex items-end gap-2">
            <Button type="submit" size="sm" loading={create.isPending}>{t('reviews.save')}</Button>
            <Button type="button" size="sm" variant="quiet" onClick={() => setOpen(false)}>{t('goals.cancel')}</Button>
          </div>
          {Object.keys(errors).length > 0 ? (
            <p role="alert" className="text-danger-text text-xs md:col-span-2 xl:col-span-4">{Object.values(errors)[0]}</p>
          ) : null}
        </form>
      ) : null}

      {isLoading ? <Skeleton block className="h-40 rounded-card" /> : null}
      {error ? <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} /> : null}
      {!isLoading && !error && rows.length === 0 ? (
        <EmptyState icon={<ClipboardList aria-hidden="true" size={20} />} title={t('reviews.emptyTitle')} body={t('reviews.emptyBody')} />
      ) : null}

      {rows.length > 0 ? (
        <div className="border-border overflow-x-auto rounded-card border">
          <table className="w-full min-w-[48rem] border-collapse text-sm">
            <caption className="sr-only">{t('tabs.reviews')}</caption>
            <thead>
              <tr className="border-border bg-surface-sunken border-b">
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('reviews.employee')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('reviews.manager')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('reviews.status')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('reviews.rating')}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">{t('reviews.cancel')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((review) => (
                <tr key={review.id} className="border-border border-b align-top last:border-0">
                  <th scope="row" className="px-4 py-2.5 text-left font-normal">
                    <span className="block font-medium">{review.employee.name}</span>
                    <span className="text-text-faint text-xs">{formatDateAd(new Date(review.updatedAt), { locale })}</span>
                  </th>
                  <td className="px-4 py-2.5">{review.manager.name}</td>
                  <td className="px-4 py-2.5">
                    <Badge tone={TONES[review.status]}>{t(`reviews.statuses.${review.status}`)}</Badge>
                  </td>
                  <td className="px-4 py-2.5">
                    <span className="tabular block">{review.rating ? `${review.rating}/5` : t('reviews.unrated')}</span>
                    {review.summary ? <span className="text-text-muted block max-w-[16rem] text-xs">{review.summary}</span> : null}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    {['pending', 'in_progress'].includes(review.status) ? (
                      cancelling?.id === review.id ? (
                        <div className="grid gap-2 text-left">
                          <label className="grid gap-1">
                            <span className="text-text-muted text-xs">{t('reviews.cancelReason')}</span>
                            <Textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} />
                          </label>
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button size="sm" variant="danger" loading={cancel.isPending} onClick={() => confirmCancel(review)}>
                              {t('reviews.confirmCancel')}
                            </Button>
                            <Button size="sm" variant="quiet" onClick={() => { setCancelling(null); setReason(''); setFeedback(null); }}>
                              {t('reviews.keep')}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button size="sm" variant="quiet" onClick={() => { setCancelling(review); setReason(''); setFeedback(null); }}>
                          {t('reviews.cancel')}
                        </Button>
                      )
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
