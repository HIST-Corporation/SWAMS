import { useTranslation } from 'react-i18next';
import { Link, useParams } from 'react-router-dom';
import { can } from '@swams/permissions';
import { Avatar, Badge, Button, Card, CardTitle, EmptyState, ErrorState, Skeleton } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { useSession } from '../../../hooks/useSession.js';
import { useProject, useSetMilestone } from '../hooks/useProjects.js';

const STATUS_TONE = { planning: 'neutral', active: 'info', at_risk: 'warning', done: 'success' };
const SEVERITY_TONE = { low: 'neutral', medium: 'warning', high: 'danger' };

function dateText(date, locale) {
  return date ? formatDateAd(new Date(`${date}T12:00:00.000Z`), { locale }) : null;
}

/**
 * `/work/projects/:id` — one project's overview: the record, its milestones
 * (resolvable by a manager) and its risks. Milestone writes are never
 * optimistic; the panel renders the project the server returns.
 */
export function ProjectPage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation('projects');
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';
  const { principal } = useSession();
  const { project, isLoading, error, refetch } = useProject(id);
  const milestone = useSetMilestone({ projectId: id });
  const manage = can(principal, 'projects.manage');
  const canSeeCompany = can(principal, 'executive.read');

  if (isLoading) {
    return (
      <div className="mx-auto grid max-w-page gap-4" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton block className="h-40 rounded-card" />
      </div>
    );
  }
  if (error) {
    return <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} />;
  }
  if (!project) {
    return <EmptyState title={t('notFound')} body={t('overview')} />;
  }

  const due = dateText(project.dueDate, locale);
  const start = dateText(project.startDate, locale);

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <header className="grid gap-2">
        <Link className="text-text-muted text-sm hover:underline" to="/work/projects">
          {t('back')}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="text-xl md:text-2xl">{project.name}</h1>
            <p className="text-text-muted mt-1 flex flex-wrap gap-2 text-sm">
              <span>{project.department?.name ?? t('orgWide')}</span>
              <span>{due ? t('due', { date: due }) : t('noDue')}</span>
            </p>
          </div>
          <Badge tone={STATUS_TONE[project.status] ?? 'neutral'}>
            {t(`status.${project.status}`)}
          </Badge>
        </div>
        {project.description ? <p className="text-text-muted max-w-reading text-sm">{project.description}</p> : null}
        <div className="text-text-faint flex flex-wrap items-center gap-4 text-xs">
          <span className="inline-flex items-center gap-1.5">
            {project.lead ? (
              <>
                <Avatar name={project.lead.name} size="sm" />
                {project.lead.name}
              </>
            ) : (
              t('noLead')
            )}
          </span>
          {start ? <span className="tabular">{t('start', { date: start })}</span> : null}
        </div>
      </header>

      {manage ? null : (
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

      <div className="grid gap-4 lg:grid-cols-2">
        <Card aria-labelledby="project-milestones-heading">
          <CardTitle id="project-milestones-heading" className="mb-0">
            {t('milestonesTitle')}
          </CardTitle>
          {project.milestones.length === 0 ? (
            <p className="text-text-muted mt-3 text-sm">{t('milestonesEmpty')}</p>
          ) : (
            <ol className="mt-3 grid gap-2">
              {project.milestones.map((item) => (
                <li
                  key={item.id}
                  className="border-border flex flex-wrap items-center justify-between gap-2 rounded-input border px-3 py-2"
                >
                  <span className="min-w-0">
                    <span className={`block text-sm ${item.status === 'done' ? 'text-text-muted line-through' : ''}`}>
                      {item.title}
                    </span>
                    <span className="text-text-faint tabular block text-xs">
                      {dateText(item.due, locale) ?? t('noDue')}
                    </span>
                  </span>
                  {manage ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={milestone.isPending}
                      onClick={() =>
                        milestone.mutate({
                          milestoneId: item.id,
                          status: item.status === 'done' ? 'open' : 'done',
                        })
                      }
                    >
                      {item.status === 'done' ? t('markOpen') : t('markDone')}
                    </Button>
                  ) : (
                    <Badge tone={item.status === 'done' ? 'success' : 'neutral'}>
                      {item.status === 'done' ? t('status.done') : t('open')}
                    </Badge>
                  )}
                </li>
              ))}
            </ol>
          )}
        </Card>

        <Card aria-labelledby="project-risks-heading">
          <CardTitle id="project-risks-heading" className="mb-0">
            {t('risksTitle')}
          </CardTitle>
          {project.risks.length === 0 ? (
            <p className="text-text-muted mt-3 text-sm">{t('risksEmpty')}</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {project.risks.map((risk) => (
                <li
                  key={risk.id}
                  className="border-border grid gap-1 rounded-input border px-3 py-2"
                >
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm">{risk.title}</span>
                    <span className="flex items-center gap-1.5">
                      <Badge tone={SEVERITY_TONE[risk.severity] ?? 'neutral'}>
                        {t(`severity.${risk.severity}`)}
                      </Badge>
                      <Badge tone={risk.status === 'open' ? 'warning' : 'neutral'}>
                        {t(`riskStatus.${risk.status}`)}
                      </Badge>
                    </span>
                  </span>
                  {risk.mitigation ? (
                    <span className="text-text-faint text-xs">{risk.mitigation}</span>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
