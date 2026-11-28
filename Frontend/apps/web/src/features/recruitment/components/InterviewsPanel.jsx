import { useState } from 'react';
import { CalendarClock, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, EmptyState, ErrorState, FormField, Input, Skeleton } from '@swams/ui';
import { useCandidates, useInterviews, useScheduleInterview, useUpdateInterview } from '../hooks/useRecruitment.js';

const CONTROL =
  'border-border bg-surface text-text rounded-input h-10 w-full border px-3 text-sm focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

const EMPTY = { candidateId: '', at: '', mode: 'video', interviewer: '' };

export function InterviewsPanel() {
  const { t, i18n } = useTranslation('recruitment');
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [errorMessage, setErrorMessage] = useState(null);
  const interviews = useInterviews();
  const candidates = useCandidates();
  const schedule = useScheduleInterview();
  const update = useUpdateInterview();
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  const set = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }));
  const candidate = (id) => candidates.rows.find((row) => row.id === id);

  const submit = (event) => {
    event.preventDefault();
    setErrorMessage(null);
    schedule.mutate(
      { ...values, at: new Date(values.at).toISOString() },
      {
        onSuccess: () => {
          setOpen(false);
          setValues(EMPTY);
        },
        onError: (error) => setErrorMessage(error.message),
      },
    );
  };

  if (interviews.isLoading) {
    return (
      <div className="grid gap-2" aria-busy="true">
        {[0, 1].map((i) => (
          <Skeleton key={i} className="h-16 rounded-card" />
        ))}
      </div>
    );
  }
  if (interviews.error) {
    return (
      <ErrorState
        message={interviews.error.message}
        requestId={interviews.error.requestId}
        onRetry={interviews.refetch}
      />
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setOpen((value) => !value)}>
          <Plus aria-hidden="true" size={15} />
          {t('interviews.schedule')}
        </Button>
      </div>

      {open ? (
        <form onSubmit={submit} className="border-border bg-surface grid gap-3 rounded-card border p-4 sm:grid-cols-4">
          <FormField label={t('interviews.candidate')} required>
            {({ id }) => (
              <select id={id} className={CONTROL} value={values.candidateId} onChange={set('candidateId')}>
                <option value="">{t('interviews.chooseCandidate')}</option>
                {candidates.rows
                  .filter((row) => row.stage !== 'hired' && row.stage !== 'rejected')
                  .map((row) => (
                    <option key={row.id} value={row.id}>
                      {row.name}
                    </option>
                  ))}
              </select>
            )}
          </FormField>
          <FormField label={t('interviews.when')} required>
            {({ id }) => (
              <Input id={id} type="datetime-local" value={values.at} onChange={set('at')} />
            )}
          </FormField>
          <FormField label={t('interviews.mode')}>
            {({ id }) => (
              <select id={id} className={CONTROL} value={values.mode} onChange={set('mode')}>
                {['video', 'onsite', 'phone'].map((mode) => (
                  <option key={mode} value={mode}>
                    {t(`interviews.modes.${mode}`)}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <FormField label={t('interviews.interviewer')} required>
            {({ id }) => (
              <Input id={id} value={values.interviewer} onChange={set('interviewer')} />
            )}
          </FormField>
          {errorMessage ? (
            <p role="alert" className="text-danger-text sm:col-span-4 text-sm">
              {errorMessage}
            </p>
          ) : null}
          <div className="flex gap-2 sm:col-span-4">
            <Button type="submit" size="sm" loading={schedule.isPending}>
              {t('interviews.save')}
            </Button>
            <Button type="button" size="sm" variant="quiet" onClick={() => setOpen(false)}>
              {t('actions.cancel', { ns: 'common' })}
            </Button>
          </div>
        </form>
      ) : null}

      {interviews.rows.length === 0 ? (
        <EmptyState
          icon={<CalendarClock aria-hidden="true" size={20} />}
          title={t('interviews.emptyTitle')}
          body={t('interviews.emptyBody')}
        />
      ) : (
        <ul className="divide-border border-border divide-y rounded-card border">
          {interviews.rows.map((row) => (
            <li key={row.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="text-sm font-medium">{candidate(row.candidateId)?.name ?? '—'}</p>
                <p className="text-text-faint text-xs">
                  {new Date(row.at).toLocaleString(locale)}
                  {' \u00b7 '}
                  {t(`interviews.modes.${row.mode}`)}
                  {' \u00b7 '}
                  {row.interviewer}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge
                  tone={
                    row.status === 'scheduled' ? 'info' : row.status === 'completed' ? 'success' : 'neutral'
                  }
                >
                  {t(`interviews.status.${row.status}`)}
                </Badge>
                {row.status === 'scheduled' ? (
                  <>
                    <Button
                      size="sm"
                      variant="success"
                      disabled={update.isPending}
                      onClick={() => update.mutate({ id: row.id, status: 'completed' })}
                    >
                      {t('interviews.complete')}
                    </Button>
                    <Button
                      size="sm"
                      variant="danger"
                      disabled={update.isPending}
                      onClick={() => update.mutate({ id: row.id, status: 'cancelled' })}
                    >
                      {t('interviews.cancel')}
                    </Button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
