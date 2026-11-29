import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AlertTriangle, ArrowRight, ClipboardList, Clock3, Users } from 'lucide-react';
import {
  Avatar,
  Badge,
  Card,
  CardTitle,
  EmptyState,
  ErrorState,
  Skeleton,
  StatTile,
} from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { useTeamLeadDashboard } from '../hooks/useDashboard.js';

const PRESENCE_TONE = { in: 'success', late: 'warning', leave: 'info', out: 'neutral' };
const PRIORITY_TONE = { high: 'danger', normal: 'warning', low: 'neutral' };

/**
 * The Team Lead's Home panel: an execution board, not a statistics page.
 *
 * It reads `GET /dashboard/team-lead`, composed server-side from the task
 * store, the attendance team board and the leave queue — so every number here
 * matches the screen its link opens. Attention rows and quick actions are
 * links into existing workflows (task board filters, corrections, leave,
 * workload); nothing claims an action the role cannot take.
 */
export function TeamLeadBoard() {
  const { t, i18n } = useTranslation('teamLead');
  const { isLoading, error, refetch, board } = useTeamLeadDashboard();
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  if (isLoading) {
    return (
      <div className="grid gap-4" aria-busy="true">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} block className="h-28 rounded-card" />
          ))}
        </div>
        <Skeleton block className="h-64 rounded-card" />
      </div>
    );
  }
  if (error) {
    return <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} />;
  }
  if (!board) return null;

  const { team, members, tasks, workload, blockers, approvals } = board;
  const attention = [
    { key: 'overdue', count: tasks.overdue, to: '/work/tasks?focus=overdue' },
    { key: 'blocked', count: tasks.blocked, to: '/work/tasks?focus=blocked' },
    { key: 'review', count: tasks.review, to: '/work/tasks?focus=review' },
    { key: 'unassigned', count: tasks.unassigned, to: '/work/tasks?focus=unassigned' },
    {
      key: 'corrections',
      count: approvals.pendingCorrections.length,
      to: '/attendance/corrections',
    },
    { key: 'leave', count: approvals.pendingLeave.length, to: '/leave' },
  ].filter((row) => row.count > 0);

  return (
    <div className="grid gap-5" aria-labelledby="team-lead-board-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id="team-lead-board-heading" className="text-base font-semibold">
            {t('title')}
          </h2>
          <p className="text-text-muted mt-1 text-sm">{t('subtitle', { count: team.headcount })}</p>
        </div>
        <Link to="/team/workload" className="text-primary text-sm underline">
          {t('openWorkload')}
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          tone="brand"
          icon={<Users aria-hidden="true" size={18} />}
          label={t('kpi.members')}
          value={String(team.headcount)}
          hint={t('kpi.presentHint', { present: team.present, late: team.late })}
        />
        <StatTile
          icon={<ClipboardList aria-hidden="true" size={18} />}
          label={t('kpi.active')}
          value={String(tasks.active)}
        />
        <StatTile
          icon={<AlertTriangle aria-hidden="true" size={18} />}
          label={t('kpi.overdue')}
          value={String(tasks.overdue)}
          hint={t('kpi.dueSoonHint', { count: tasks.dueSoon })}
        />
        <StatTile
          icon={<Clock3 aria-hidden="true" size={18} />}
          label={t('kpi.onLeave')}
          value={String(team.onLeave)}
          hint={t('kpi.notInHint', { count: team.notIn })}
        />
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <Card className="grid content-start gap-3">
          <CardTitle className="mb-0">{t('attention.title')}</CardTitle>
          {attention.length === 0 ? (
            <EmptyState title={t('attention.emptyTitle')} body={t('attention.emptyBody')} />
          ) : (
            <ul className="divide-border divide-y">
              {attention.map((row) => (
                <li key={row.key}>
                  <Link
                    to={row.to}
                    className="hover:bg-surface-sunken focus-visible:ring-primary flex items-center justify-between gap-3 rounded-input px-1 py-3 text-sm focus-visible:outline-none focus-visible:ring-2"
                  >
                    <span>{t(`attention.${row.key}`)}</span>
                    <span className="flex items-center gap-2">
                      <Badge
                        tone={row.key === 'overdue' || row.key === 'blocked' ? 'danger' : 'warning'}
                      >
                        {row.count}
                      </Badge>
                      <ArrowRight aria-hidden="true" size={15} className="text-text-faint" />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="grid content-start gap-3">
          <div className="flex items-center justify-between gap-3">
            <CardTitle className="mb-0">{t('teamToday.title')}</CardTitle>
            <Link to="/attendance/team" className="text-primary text-xs underline">
              {t('teamToday.openBoard')}
            </Link>
          </div>
          <ul className="divide-border divide-y">
            {members.map((member) => (
              <li key={member.id} className="flex items-center gap-3 py-2.5">
                <Avatar name={member.name} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{member.name}</span>
                  <span className="text-text-faint block text-xs">
                    {t('teamToday.tasks', { count: member.openTasks })}
                    {member.overdueTasks > 0
                      ? ` · ${t('teamToday.overdue', { count: member.overdueTasks })}`
                      : ''}
                  </span>
                </span>
                <Badge tone={PRESENCE_TONE[member.presence] ?? 'neutral'}>
                  {t(`teamToday.presence.${member.presence}`, {
                    defaultValue: member.presence,
                  })}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <Card className="grid content-start gap-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="mb-0">{t('workload.title')}</CardTitle>
          <Link to="/work/tasks" className="text-primary text-xs underline">
            {t('workload.openBoard')}
          </Link>
        </div>
        {workload.length === 0 ? (
          <EmptyState title={t('workload.emptyTitle')} body={t('workload.emptyBody')} />
        ) : (
          <>
            {/* A phone gets the same rows as a list: four columns squeeze a task
                title into five lines at 360px. */}
            <ul className="divide-border divide-y sm:hidden">
              {workload.map((task) => (
                <li key={task.id} className="py-2.5">
                  <p className="text-sm">{task.title}</p>
                  <p className="text-text-faint mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                    <span>{task.assignee ? task.assignee.name : t('workload.unassigned')}</span>
                    <span aria-hidden="true">{'·'}</span>
                    <span className={task.overdue ? 'text-danger-text' : undefined}>
                      {task.due
                        ? formatDateAd(new Date(`${task.due}T12:00:00Z`), { locale })
                        : t('workload.noDue')}
                    </span>
                    <Badge tone={PRIORITY_TONE[task.priority] ?? 'neutral'}>
                      {t(`workload.priority.${task.priority}`)}
                    </Badge>
                  </p>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full border-collapse text-sm">
                <caption className="sr-only">{t('workload.title')}</caption>
                <thead>
                  <tr className="border-border text-text-muted border-b text-left text-xs">
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t('workload.col.task')}
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t('workload.col.assignee')}
                    </th>
                    <th scope="col" className="py-2 pr-3 font-medium">
                      {t('workload.col.due')}
                    </th>
                    <th scope="col" className="py-2 font-medium">
                      {t('workload.col.priority')}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {workload.map((task) => (
                    <tr key={task.id} className="border-border border-b last:border-0">
                      <td className="py-2.5 pr-3">{task.title}</td>
                      <td className="py-2.5 pr-3">
                        {task.assignee ? task.assignee.name : t('workload.unassigned')}
                      </td>
                      <td className="tabular py-2.5 pr-3">
                        {task.due ? (
                          <span className={task.overdue ? 'text-danger-text' : undefined}>
                            {formatDateAd(new Date(`${task.due}T12:00:00Z`), { locale })}
                          </span>
                        ) : (
                          t('workload.noDue')
                        )}
                      </td>
                      <td className="py-2.5">
                        <Badge tone={PRIORITY_TONE[task.priority] ?? 'neutral'}>
                          {t(`workload.priority.${task.priority}`)}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {blockers.length > 0 ? (
          <div className="border-border mt-2 border-t pt-3">
            <p className="text-text-faint text-xs font-semibold uppercase tracking-wide">
              {t('workload.blockedTitle')}
            </p>
            <ul className="mt-2 grid gap-1.5">
              {blockers.map((task) => (
                <li key={task.id} className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge tone="danger">{t('workload.blocked')}</Badge>
                  <span>{task.title}</span>
                  <span className="text-text-faint text-xs">{task.assignee?.name ?? ''}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
