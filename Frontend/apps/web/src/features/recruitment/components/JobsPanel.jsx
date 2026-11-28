import { useState } from 'react';
import { BriefcaseBusiness, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, EmptyState, ErrorState, FormField, Input, Skeleton } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { useCreateJob, useJobs, useUpdateJob } from '../hooks/useRecruitment.js';

const CONTROL =
  'border-border bg-surface text-text rounded-input h-10 w-full border px-3 text-sm focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

const TITLES = ['frontendEngineer', 'qaEngineer', 'productDesigner', 'devopsEngineer'];
const DEPTS = ['engineering', 'design', 'marketing', 'finance', 'support'];

const EMPTY = {
  titleKey: 'frontendEngineer',
  dept: 'engineering',
  designationKey: 'frontend',
  employmentType: 'full_time',
  site: 'Baneshwor',
  openings: 1,
};

export function JobsPanel({ meta }) {
  const { t, i18n } = useTranslation('recruitment');
  const { t: tn } = useTranslation('nav');
  const jobs = useJobs();
  const create = useCreateJob();
  const update = useUpdateJob();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [errorMessage, setErrorMessage] = useState(null);
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  const set = (key) => (event) =>
    setValues((current) => ({ ...current, [key]: event.target.value }));

  const submit = (event) => {
    event.preventDefault();
    setErrorMessage(null);
    create.mutate(
      { ...values, openings: Number(values.openings) },
      {
        onSuccess: () => {
          setOpen(false);
          setValues(EMPTY);
        },
        onError: (error) => setErrorMessage(error.message),
      },
    );
  };

  if (jobs.isLoading) {
    return (
      <div className="grid gap-2" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-16 rounded-card" />
        ))}
      </div>
    );
  }
  if (jobs.error) {
    return <ErrorState message={jobs.error.message} requestId={jobs.error.requestId} onRetry={jobs.refetch} />;
  }

  return (
    <div className="grid gap-4">
      <div className="flex justify-end">
        <Button size="sm" onClick={() => setOpen((value) => !value)}>
          <Plus aria-hidden="true" size={15} />
          {t('jobs.add')}
        </Button>
      </div>

      {open ? (
        <form onSubmit={submit} className="border-border bg-surface grid gap-3 rounded-card border p-4 sm:grid-cols-3">
          <FormField label={t('jobs.title')} required>
            {({ id }) => (
              <select id={id} className={CONTROL} value={values.titleKey} onChange={set('titleKey')}>
                {TITLES.map((key) => (
                  <option key={key} value={key}>
                    {t(`jobTitles.${key}`)}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <FormField label={t('jobs.dept')} required>
            {({ id }) => (
              <select id={id} className={CONTROL} value={values.dept} onChange={set('dept')}>
                {DEPTS.map((key) => (
                  <option key={key} value={key}>
                    {t(`departments.${key}`, { ns: 'people', defaultValue: key })}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <FormField label={t('jobs.employmentType')}>
            {({ id }) => (
              <select id={id} className={CONTROL} value={values.employmentType} onChange={set('employmentType')}>
                {(meta?.employmentTypes ?? ['full_time']).map((key) => (
                  <option key={key} value={key}>
                    {t(`employmentType.${key}`, { ns: 'people' })}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <FormField label={t('jobs.designation')}>
            {({ id }) => (
              <select id={id} className={CONTROL} value={values.designationKey} onChange={set('designationKey')}>
                {(meta?.designations ?? ['frontend']).map((key) => (
                  <option key={key} value={key}>
                    {tn(`job.${key}`)}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <FormField label={t('jobs.site')}>
            {({ id }) => <Input id={id} value={values.site} onChange={set('site')} />}
          </FormField>
          <FormField label={t('jobs.openings')} required>
            {({ id }) => (
              <Input id={id} type="number" min={1} value={values.openings} onChange={set('openings')} />
            )}
          </FormField>
          {errorMessage ? (
            <p role="alert" className="text-danger-text sm:col-span-3 text-sm">
              {errorMessage}
            </p>
          ) : null}
          <div className="flex gap-2 sm:col-span-3">
            <Button type="submit" size="sm" loading={create.isPending}>
              {t('jobs.save')}
            </Button>
            <Button type="button" size="sm" variant="quiet" onClick={() => setOpen(false)}>
              {t('actions.cancel', { ns: 'common' })}
            </Button>
          </div>
        </form>
      ) : null}

      {jobs.rows.length === 0 ? (
        <EmptyState
          icon={<BriefcaseBusiness aria-hidden="true" size={20} />}
          title={t('jobs.emptyTitle')}
          body={t('jobs.emptyBody')}
        />
      ) : (
        <ul className="divide-border border-border divide-y rounded-card border">
          {jobs.rows.map((job) => (
            <li key={job.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
              <div>
                <p className="text-sm font-medium">{t(`jobTitles.${job.titleKey}`)}</p>
                <p className="text-text-faint text-xs">
                  {t(`departments.${job.dept}`, { ns: 'people', defaultValue: job.dept })}
                  {' \u00b7 '}
                  {job.site}
                  {' \u00b7 '}
                  {t('jobs.positions', { count: job.openings })}
                  {' \u00b7 '}
                  {formatDateAd(new Date(job.postedAt), { locale })}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Badge tone={job.status === 'open' ? 'success' : job.status === 'paused' ? 'warning' : 'neutral'}>
                  {t(`jobs.status.${job.status}`)}
                </Badge>
                <Button
                  size="sm"
                  variant="quiet"
                  disabled={update.isPending}
                  onClick={() =>
                    update.mutate({
                      id: job.id,
                      status: job.status === 'open' ? 'paused' : 'open',
                    })
                  }
                >
                  {job.status === 'open' ? t('jobs.pause') : t('jobs.publish')}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
