import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Badge, Card, CardTitle, ErrorState, Skeleton } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { useProjects } from '../../projects/index.js';

/** Status → badge tone. The word beside it carries the meaning (8.9). */
const TONE = { planning: 'neutral', active: 'info', at_risk: 'warning', done: 'success' };

/**
 * Project portfolio — the projects `GET /projects` returns for this session,
 * with the milestone progress and open-risk counts the same payload states.
 *
 * Read-only on purpose: a project's milestones and risks belong to the
 * department manager who owns it, so a row opens the project overview but offers
 * no action there. The status words, the milestone count and the risk count come
 * from the `projects` catalog, the same keys `/work/projects` renders.
 */
export function ProjectPortfolio() {
  const { t, i18n } = useTranslation('executive');
  const { t: tp } = useTranslation('projects');
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';
  const { rows, isLoading, error, refetch } = useProjects();

  if (isLoading) {
    return (
      <Card aria-busy="true" aria-labelledby="exec-portfolio">
        <CardTitle id="exec-portfolio">{t('portfolio.title')}</CardTitle>
        <div className="grid gap-3 lg:grid-cols-2">
          {[0, 1].map((n) => (
            <Skeleton key={n} block className="h-36 rounded-input" />
          ))}
        </div>
      </Card>
    );
  }

  if (error) {
    return <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} />;
  }

  return (
    <Card className="min-w-0" aria-labelledby="exec-portfolio">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <CardTitle id="exec-portfolio" className="mb-0">
          {t('portfolio.title')}
        </CardTitle>
        <p className="text-text-faint text-xs">{t('portfolio.subtitle')}</p>
      </div>

      {rows.length === 0 ? (
        <div className="mt-4 text-sm">
          <p className="text-text">{t('portfolio.emptyTitle')}</p>
          <p className="text-text-faint mt-1">{t('portfolio.emptyBody')}</p>
        </div>
      ) : (
        <>
          <ul className="mt-4 grid gap-3 lg:grid-cols-2">
            {rows.map((project) => {
              const total = project.milestones?.total ?? 0;
              const done = project.milestones?.done ?? 0;
              const progress = total ? Math.round((done / total) * 100) : 0;
              return (
                <li
                  key={project.id}
                  className="border-border bg-surface rounded-input border p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">{project.name}</p>
                      <p className="text-text-faint mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs">
                        <span className="truncate">
                          {project.department?.name ?? tp('orgWide')}
                        </span>
                        <span
                          aria-hidden="true"
                          className="bg-border h-1 w-1 shrink-0 rounded-full"
                        />
                        <span className="truncate">{project.lead?.name ?? tp('noLead')}</span>
                      </p>
                    </div>
                    <Badge tone={TONE[project.status] ?? 'neutral'}>
                      {tp(`status.${project.status}`)}
                    </Badge>
                  </div>

                  <div className="mt-3 grid gap-1">
                    <p className="text-text-muted text-xs">
                      {total ? tp('milestones', { done, total }) : tp('noMilestones')}
                    </p>
                    <span
                      aria-hidden="true"
                      className="bg-surface-sunken block h-1 w-full overflow-hidden rounded-pill"
                    >
                      <span className="bg-primary block h-full" style={{ width: `${progress}%` }} />
                    </span>
                  </div>

                  <div className="text-text-faint mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span>
                      {project.risks?.open
                        ? tp('riskSummary', { open: project.risks.open, high: project.risks.high })
                        : tp('noRisks')}
                    </span>
                    <span className="tabular">
                      {project.dueDate
                        ? tp('due', {
                            date: formatDateAd(new Date(`${project.dueDate}T12:00:00Z`), { locale }),
                          })
                        : tp('noDue')}
                    </span>
                  </div>

                  <Link
                    to={`/work/projects/${project.id}`}
                    className="text-primary mt-2 inline-flex text-xs font-medium hover:underline"
                  >
                    {t('portfolio.openProject')}
                    <span className="sr-only">{project.name}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className="text-text-faint mt-3 text-xs">{t('portfolio.readOnly')}</p>
        </>
      )}
    </Card>
  );
}
