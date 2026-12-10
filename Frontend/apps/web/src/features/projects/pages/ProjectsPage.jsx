import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { can } from '@swams/permissions';
import { Badge, Button, Card, CardTitle, EmptyState, ErrorState, Skeleton } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { useSession } from '../../../hooks/useSession.js';
import { useCreateProject, useProjects } from '../hooks/useProjects.js';

const STATUS_TONE = { planning: 'neutral', active: 'info', at_risk: 'warning', done: 'success' };

/** A calendar date in the session's locale (dates are strings, not timestamps). */
function dueText(date, locale) {
  return formatDateAd(new Date(`${date}T12:00:00.000Z`), { locale });
}

/** The create form — only rendered for a session that holds `projects.manage`. */
function NewProject({ onCreated }) {
  const { t } = useTranslation('projects');
  const [name, setName] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [feedback, setFeedback] = useState(null);
  const create = useCreateProject({
    onSuccess: () => {
      setName('');
      setDueDate('');
      setFeedback({ tone: 'success', text: t('created') });
      onCreated?.();
    },
    onError: (error) => setFeedback({ tone: 'error', text: error.message }),
  });

  const submit = (event) => {
    event.preventDefault();
    if (!name.trim() || create.isPending) return;
    setFeedback(null);
    create.mutate({ name: name.trim(), dueDate: dueDate || null });
  };

  return (
    <Card aria-labelledby="new-project-heading">
      <CardTitle id="new-project-heading" className="mb-0">
        {t('newTitle')}
      </CardTitle>
      <form className="mt-4 grid gap-3" onSubmit={submit}>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{t('name')}</span>
          <input
            className="border-border bg-surface-sunken focus:border-primary rounded-input border px-3 py-2 text-sm outline-none"
            value={name}
            maxLength={80}
            placeholder={t('namePlaceholder')}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{t('dueDate')}</span>
          <input
            type="date"
            className="border-border bg-surface-sunken focus:border-primary rounded-input border px-3 py-2 text-sm outline-none"
            value={dueDate}
            onChange={(event) => setDueDate(event.target.value)}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={!name.trim() || create.isPending} loading={create.isPending}>
            {create.isPending ? t('creating') : t('create')}
          </Button>
          {feedback ? (
            <p
              role={feedback.tone === 'error' ? 'alert' : 'status'}
              className={`text-xs ${feedback.tone === 'error' ? 'text-danger-text' : 'text-success-text'}`}
            >
              {feedback.text}
            </p>
          ) : null}
        </div>
      </form>
    </Card>
  );
}

/**
 * `/work/projects` — the portfolio. One card per project the server scoped to
 * this session: status, lead, due date, milestone progress and open risks.
 */
export function ProjectsPage() {
  const { t, i18n } = useTranslation('projects');
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';
  const { principal } = useSession();
  const { rows, isLoading, error, refetch } = useProjects();
  const manage = can(principal, 'projects.manage');
  const canSeeCompany = can(principal, 'executive.read');

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <header>
        <h1 className="text-xl md:text-2xl">{t('title')}</h1>
        <p className="text-text-muted mt-1 text-sm">{t('subtitle')}</p>
      </header>

      {manage ? (
        <NewProject onCreated={refetch} />
      ) : (
        <p className="text-text-muted text-sm">
          {t('readOnlyNote')}
          {canSeeCompany ? (
            <>
              {' '}
              <Link className="text-primary hover:underline" to="/executive">
                {t('backToExecutive')}
              </Link>
            </>
          ) : null}
        </p>
      )}

      {isLoading ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3" aria-busy="true">
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} block className="h-32 rounded-card" />
          ))}
        </div>
      ) : error ? (
        <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} />
      ) : rows.length === 0 ? (
        <EmptyState title={t('emptyTitle')} body={t('emptyBody')} />
      ) : (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((project) => {
            const progress = project.milestones.total
              ? Math.round((project.milestones.done / project.milestones.total) * 100)
              : 0;
            return (
              <Link
                key={project.id}
                to={`/work/projects/${project.id}`}
                className="border-border bg-surface rounded-card focus-visible:ring-primary grid gap-3 border p-4 focus-visible:outline-none focus-visible:ring-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{project.name}</span>
                    <span className="text-text-faint block truncate text-xs">
                      {project.department?.name ?? t('orgWide')}
                    </span>
                  </span>
                  <Badge tone={STATUS_TONE[project.status] ?? 'neutral'}>
                    {t(`status.${project.status}`)}
                  </Badge>
                </div>

                <div className="grid gap-1">
                  <p className="text-text-muted text-xs">
                    {project.milestones.total
                      ? t('milestones', {
                          done: project.milestones.done,
                          total: project.milestones.total,
                        })
                      : t('noMilestones')}
                  </p>
                  <span
                    aria-hidden="true"
                    className="bg-surface-sunken block h-1 w-full overflow-hidden rounded-pill"
                  >
                    <span className="bg-primary block h-full" style={{ width: `${progress}%` }} />
                  </span>
                </div>

                <div className="text-text-faint flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span>
                    {project.risks.open
                      ? t('riskSummary', { open: project.risks.open, high: project.risks.high })
                      : t('noRisks')}
                  </span>
                  <span className="tabular">
                    {project.dueDate ? t('due', { date: dueText(project.dueDate, locale) }) : t('noDue')}
                  </span>
                </div>
              </Link>
            );
          })}
        </section>
      )}
    </div>
  );
}
