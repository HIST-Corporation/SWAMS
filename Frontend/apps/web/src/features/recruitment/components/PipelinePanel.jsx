import { useState } from 'react';
import { Plus, UserRoundCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, EmptyState, ErrorState, FormField, Input, Skeleton, Textarea } from '@swams/ui';
import {
  useCandidates,
  useCreateCandidate,
  useJobs,
  useMoveCandidate,
} from '../hooks/useRecruitment.js';
import { PIPELINE_STAGES } from '../mocks/fixtures.js';

const CONTROL =
  'border-border bg-surface text-text rounded-input h-10 w-full border px-3 text-sm focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

const TONE = {
  applied: 'neutral',
  screening: 'info',
  shortlisted: 'violet',
  interview: 'info',
  assessment: 'warning',
  offer: 'warning',
  hired: 'success',
  rejected: 'danger',
};

const EMPTY = { name: '', email: '', phone: '', jobId: '', note: '' };

export function PipelinePanel() {
  const { t } = useTranslation('recruitment');
  const [jobFilter, setJobFilter] = useState('');
  const [adding, setAdding] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [errorMessage, setErrorMessage] = useState(null);

  const jobs = useJobs();
  const candidates = useCandidates(jobFilter ? { jobId: jobFilter } : {});
  const create = useCreateCandidate();

  const set = (key) => (event) => setValues((current) => ({ ...current, [key]: event.target.value }));
  const jobTitle = (jobId) => {
    const job = jobs.rows.find((row) => row.id === jobId);
    return job ? t(`jobTitles.${job.titleKey}`) : '—';
  };

  const submit = (event) => {
    event.preventDefault();
    setErrorMessage(null);
    create.mutate(values, {
      onSuccess: () => {
        setAdding(false);
        setValues(EMPTY);
      },
      onError: (error) => setErrorMessage(error.message),
    });
  };

  if (candidates.isLoading) {
    return (
      <div className="grid gap-2" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-20 rounded-card" />
        ))}
      </div>
    );
  }
  if (candidates.error) {
    return (
      <ErrorState
        message={candidates.error.message}
        requestId={candidates.error.requestId}
        onRetry={candidates.refetch}
      />
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1">
          <span className="text-text-muted text-xs font-medium">{t('pipeline.jobFilter')}</span>
          <select className={CONTROL} value={jobFilter} onChange={(event) => setJobFilter(event.target.value)}>
            <option value="">{t('pipeline.allJobs')}</option>
            {jobs.rows.map((job) => (
              <option key={job.id} value={job.id}>
                {t(`jobTitles.${job.titleKey}`)}
              </option>
            ))}
          </select>
        </label>
        <Button size="sm" onClick={() => setAdding((value) => !value)}>
          <Plus aria-hidden="true" size={15} />
          {t('pipeline.addCandidate')}
        </Button>
      </div>

      {adding ? (
        <form onSubmit={submit} className="border-border bg-surface grid gap-3 rounded-card border p-4 sm:grid-cols-3">
          <FormField label={t('pipeline.name')} required>
            {({ id }) => <Input id={id} value={values.name} onChange={set('name')} />}
          </FormField>
          <FormField label={t('pipeline.email')} required>
            {({ id }) => (
              <Input id={id} type="email" value={values.email} onChange={set('email')} />
            )}
          </FormField>
          <FormField label={t('pipeline.phone')}>
            {({ id }) => <Input id={id} value={values.phone} onChange={set('phone')} />}
          </FormField>
          <FormField label={t('pipeline.job')} required>
            {({ id }) => (
              <select id={id} className={CONTROL} value={values.jobId} onChange={set('jobId')}>
                <option value="">{t('pipeline.chooseJob')}</option>
                {jobs.rows.map((job) => (
                  <option key={job.id} value={job.id}>
                    {t(`jobTitles.${job.titleKey}`)}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <FormField label={t('pipeline.note')} className="sm:col-span-2">
            {({ id }) => <Input id={id} value={values.note} onChange={set('note')} />}
          </FormField>
          {errorMessage ? (
            <p role="alert" className="text-danger-text sm:col-span-3 text-sm">
              {errorMessage}
            </p>
          ) : null}
          <div className="flex gap-2 sm:col-span-3">
            <Button type="submit" size="sm" loading={create.isPending}>
              {t('pipeline.saveCandidate')}
            </Button>
            <Button type="button" size="sm" variant="quiet" onClick={() => setAdding(false)}>
              {t('actions.cancel', { ns: 'common' })}
            </Button>
          </div>
        </form>
      ) : null}

      {candidates.rows.length === 0 ? (
        <EmptyState
          icon={<UserRoundCheck aria-hidden="true" size={20} />}
          title={t('pipeline.emptyTitle')}
          body={t('pipeline.emptyBody')}
        />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {candidates.rows.map((candidate) => (
            <CandidateCard
              key={candidate.id}
              candidate={candidate}
              jobLabel={jobTitle(candidate.jobId)}
            />
          ))}
        </ul>
      )}
      <p className="text-text-faint text-xs">{t('pipeline.metaNote', { total: candidates.rows.length })}</p>
    </div>
  );
}

function CandidateCard({ candidate, jobLabel }) {
  const { t } = useTranslation('recruitment');
  const move = useMoveCandidate();
  const [nextStage, setNextStage] = useState('');
  const [note, setNote] = useState('');
  const [feedback, setFeedback] = useState(null);

  const needsNote = nextStage === 'rejected';
  const needsConfirm = nextStage === 'hired';
  const noteMissing = needsNote && note.trim().length === 0;

  const apply = () => {
    if (!nextStage || noteMissing || move.isPending) return;
    setFeedback(null);
    move.mutate(
      { id: candidate.id, stage: nextStage, note: note.trim() },
      {
        onSuccess: () => {
          setNextStage('');
          setNote('');
        },
        onError: (error) => setFeedback(error.message),
      },
    );
  };

  return (
    <li className="bg-surface border-border rounded-card border p-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{candidate.name}</p>
          <p className="text-text-faint truncate text-xs">{jobLabel}</p>
        </div>
        <Badge tone={TONE[candidate.stage] ?? 'neutral'}>{t(`stages.${candidate.stage}`)}</Badge>
      </div>

      <p className="text-text-muted mt-2 text-xs">{candidate.email}</p>
      {candidate.note ? <p className="text-text-faint mt-1 text-xs">{candidate.note}</p> : null}
      {candidate.employeeId ? (
        <p className="text-success-text mt-1 text-xs">{t('pipeline.hiredAs', { id: candidate.employeeId })}</p>
      ) : null}

      {candidate.stage === 'hired' ? null : (
        <div className="mt-3 grid gap-2">
          <label className="grid gap-1">
            <span className="text-text-faint text-xs">{t('pipeline.moveTo')}</span>
            <select
              className={CONTROL}
              value={nextStage}
              onChange={(event) => {
                setNextStage(event.target.value);
                setNote('');
              }}
            >
              <option value="">{t('pipeline.chooseStage')}</option>
              {PIPELINE_STAGES.filter((stage) => stage !== candidate.stage && stage !== 'hired').map(
                (stage) => (
                  <option key={stage} value={stage}>
                    {t(`stages.${stage}`)}
                  </option>
                ),
              )}
              <option value="hired">{t('stages.hired')}</option>
            </select>
          </label>

          {needsNote ? (
            <Textarea
              rows={2}
              value={note}
              onChange={(event) => setNote(event.target.value)}
              placeholder={t('pipeline.rejectReason')}
              aria-label={t('pipeline.rejectReason')}
            />
          ) : null}
          {needsConfirm ? <p className="text-warning-text text-xs">{t('pipeline.hireConfirm')}</p> : null}
          {noteMissing ? <p className="text-text-muted text-xs">{t('pipeline.reasonRequired')}</p> : null}
          {feedback ? (
            <p role="alert" className="text-danger-text text-xs">
              {feedback}
            </p>
          ) : null}

          {nextStage ? (
            <div className="flex gap-2">
              <Button
                size="sm"
                variant={needsConfirm ? 'primary' : 'secondary'}
                disabled={noteMissing || move.isPending}
                loading={move.isPending}
                onClick={apply}
              >
                {needsConfirm ? t('pipeline.confirmHire') : t('pipeline.confirmMove')}
              </Button>
              <Button size="sm" variant="quiet" onClick={() => setNextStage('')}>
                {t('actions.cancel', { ns: 'common' })}
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </li>
  );
}
