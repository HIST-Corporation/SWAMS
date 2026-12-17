import { useState } from 'react';
import { Plus, Target } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, EmptyState, ErrorState, Input, Skeleton } from '@swams/ui';
import { useCreateGoal, useUpdateGoal } from '../hooks/usePerformance.js';

const EMPTY = { employeeId: '', cycleId: '', title: '', weight: '' };

export function GoalsPanel({ goals, cycles, employees, isLoading, error, refetch }) {
  const { t } = useTranslation('performance');
  const create = useCreateGoal();
  const update = useUpdateGoal();
  const [cycleFilter, setCycleFilter] = useState('');
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);

  const activeCycles = cycles.filter((cycle) => cycle.status !== 'closed');
  const rows = goals.filter((goal) => !cycleFilter || goal.cycleId === cycleFilter);
  const set = (key) => (event) => setValues((v) => ({ ...v, [key]: event.target.value }));

  const submit = (event) => {
    event.preventDefault();
    const next = {};
    if (!values.employeeId) next.employee = t('goals.errors.employee');
    if (!values.cycleId) next.cycle = t('goals.errors.cycle');
    if (!values.title.trim()) next.title = t('goals.errors.title');
    const weight = Number(values.weight);
    if (!Number.isFinite(weight) || weight < 1 || weight > 100) next.weight = t('goals.errors.weight');
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    const employee = employees.find((person) => person.id === values.employeeId);
    setFeedback(null);
    create.mutate(
      {
        employeeId: values.employeeId,
        employeeName: employee?.name,
        cycleId: values.cycleId,
        title: values.title.trim(),
        weight,
      },
      {
        onSuccess: () => {
          setValues(EMPTY);
          setOpen(false);
          setFeedback({ tone: 'success', text: t('goals.saved') });
        },
        onError: (err) =>
          setFeedback({
            tone: 'error',
            text: err.code === 'weight_total' ? t('goals.errors.weightTotal') : err.message,
          }),
      },
    );
  };

  const patch = (goal, input) => {
    setFeedback(null);
    update.mutate(
      { id: goal.id, ...input },
      {
        onSuccess: () => setFeedback({ tone: 'success', text: t('goals.updated') }),
        onError: (err) => setFeedback({ tone: 'error', text: err.message }),
      },
    );
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1">
          <span className="text-text-muted text-xs font-medium">{t('goals.cycle')}</span>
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
          {t('goals.add')}
        </Button>
      </div>

      {feedback ? (
        <p role={feedback.tone === 'error' ? 'alert' : 'status'} className={feedback.tone === 'error' ? 'text-danger-text text-sm' : 'text-success-text text-sm'}>
          {feedback.text}
        </p>
      ) : null}

      {open ? (
        <form onSubmit={submit} noValidate className="border-border bg-surface grid gap-3 rounded-card border p-4 md:grid-cols-2 xl:grid-cols-5">
          <label className="grid gap-1">
            <span className="text-text-muted text-xs font-medium">{t('goals.employee')}</span>
            <select value={values.employeeId} onChange={set('employeeId')} className="border-border bg-surface rounded-input h-10 border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow">
              <option value="">{t('goals.chooseEmployee')}</option>
              {employees.map((person) => (
                <option key={person.id} value={person.id}>{person.name}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-text-muted text-xs font-medium">{t('goals.cycle')}</span>
            <select value={values.cycleId} onChange={set('cycleId')} className="border-border bg-surface rounded-input h-10 border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow">
              <option value="">{t('goals.chooseCycle')}</option>
              {(activeCycles.length > 0 ? activeCycles : cycles).map((cycle) => (
                <option key={cycle.id} value={cycle.id}>{cycle.name}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 md:col-span-2 xl:col-span-2">
            <span className="text-text-muted text-xs font-medium">{t('goals.title')}</span>
            <Input value={values.title} placeholder={t('goals.titlePlaceholder')} onChange={set('title')} invalid={Boolean(errors.title)} />
          </label>
          <label className="grid gap-1">
            <span className="text-text-muted text-xs font-medium">{t('goals.weight')}</span>
            <Input type="number" min={1} max={100} value={values.weight} onChange={set('weight')} />
          </label>
          <div className="flex items-end gap-2 md:col-span-2 xl:col-span-5">
            <Button type="submit" size="sm" loading={create.isPending}>{t('goals.save')}</Button>
            <Button type="button" size="sm" variant="quiet" onClick={() => setOpen(false)}>{t('goals.cancel')}</Button>
          </div>
          {Object.keys(errors).length > 0 ? (
            <p role="alert" className="text-danger-text text-xs md:col-span-2 xl:col-span-5">
              {Object.values(errors)[0]}
            </p>
          ) : null}
        </form>
      ) : null}

      {isLoading ? <Skeleton block className="h-40 rounded-card" /> : null}
      {error ? <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} /> : null}
      {!isLoading && !error && rows.length === 0 ? (
        <EmptyState icon={<Target aria-hidden="true" size={20} />} title={t('goals.emptyTitle')} body={t('goals.emptyBody')} />
      ) : null}

      {rows.length > 0 ? (
        <div className="border-border overflow-x-auto rounded-card border">
          <table className="w-full min-w-[46rem] border-collapse text-sm">
            <caption className="sr-only">{t('tabs.goals')}</caption>
            <thead>
              <tr className="border-border bg-surface-sunken border-b">
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('goals.employee')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('goals.title')}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">{t('goals.weight')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('goals.progress')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('goals.status')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((goal) => (
                <tr key={goal.id} className="border-border border-b last:border-0">
                  <th scope="row" className="px-4 py-2.5 text-left font-normal">{goal.employee.name}</th>
                  <td className="px-4 py-2.5">{goal.title}</td>
                  <td className="tabular px-4 py-2.5 text-right">{t('goals.percent', { value: goal.weight })}</td>
                  <td className="px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <progress className="accent-primary h-2 w-20" value={goal.progress} max={100} aria-label={t('goals.progress')}>
                        {t('goals.percent', { value: goal.progress })}
                      </progress>
                      <select
                        aria-label={`${t('goals.update')} — ${goal.title}`}
                        value={goal.progress}
                        disabled={update.isPending}
                        onChange={(event) => patch(goal, { progress: Number(event.target.value) })}
                        className="border-border bg-surface rounded-input h-8 border px-2 text-xs"
                      >
                        {Array.from({ length: 11 }, (_, index) => index * 10).map((value) => (
                          <option key={value} value={value}>{t('goals.percent', { value })}</option>
                        ))}
                      </select>
                    </div>
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      aria-label={`${t('goals.status')} — ${goal.title}`}
                      value={goal.status}
                      disabled={update.isPending}
                      onChange={(event) => patch(goal, { status: event.target.value })}
                      className="border-border bg-surface rounded-input h-8 border px-2 text-xs"
                    >
                      {['on_track', 'at_risk', 'achieved'].map((status) => (
                        <option key={status} value={status}>{t(`goals.statuses.${status}`)}</option>
                      ))}
                    </select>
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
