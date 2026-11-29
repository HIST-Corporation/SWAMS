import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, ClipboardList, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Avatar,
  Badge,
  EmptyState,
  ErrorState,
  PageHeader,
  PreviewNotice,
  Skeleton,
  StatTile,
} from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { useTeamAttendance } from '../../attendance/index.js';
import { useTaskBoard } from '../../tasks/index.js';

const PRESENCE_TONE = { in: 'success', late: 'warning', leave: 'info', out: 'neutral' };

/**
 * `/team/workload` — how work is distributed across the team lead's pod.
 *
 * Both sides are server-scoped: `GET /attendance/team` supplies the pod's
 * members and presence, `GET /tasks` the pod's tasks (the mock applies the same
 * team scope to both). The table counts tasks — it deliberately does NOT claim
 * a capacity percentage, because SWAMS has no stored effort or capacity model.
 * Every member row opens the task board filtered to their work, where the lead
 * can actually reassign it.
 */
export function TeamWorkloadPage() {
  const { t, i18n } = useTranslation('teamLead');
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';
  const attendance = useTeamAttendance();
  const board = useTaskBoard();

  const today = new Date().toISOString().slice(0, 10);

  const rows = useMemo(() => {
    const members = attendance.rows ?? [];
    const tasks = (board.rows ?? []).filter((task) => task.lane !== 'done');
    return members
      .map((member) => {
        const mine = tasks.filter((task) => task.assignee?.id === member.id);
        const overdue = mine.filter((task) => task.due && task.due < today);
        const nextDue = mine
          .map((task) => task.due)
          .filter(Boolean)
          .sort()[0];
        return {
          ...member,
          openTasks: mine.length,
          highTasks: mine.filter((task) => task.priority === 'high').length,
          overdueTasks: overdue.length,
          nextDue: nextDue ?? null,
        };
      })
      .sort((a, b) => b.overdueTasks - a.overdueTasks || b.openTasks - a.openTasks);
  }, [attendance.rows, board.rows, today]);

  const unassigned = (board.rows ?? []).filter((task) => task.lane !== 'done' && !task.assignee);
  const active = (board.rows ?? []).filter((task) => task.lane !== 'done');
  const overdue = active.filter((task) => task.due && task.due < today);

  if (attendance.isLoading || board.isLoading) {
    return (
      <div className="mx-auto grid max-w-page gap-4" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((n) => (
            <Skeleton key={n} block className="h-28 rounded-card" />
          ))}
        </div>
        <Skeleton block className="h-64 rounded-card" />
      </div>
    );
  }

  const error = attendance.error ?? board.error;
  if (error) {
    return (
      <ErrorState
        message={error.message}
        requestId={error.requestId}
        onRetry={() => {
          attendance.refetch();
          board.refetch();
        }}
      />
    );
  }

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <PageHeader
        title={t('workloadPage.title')}
        sub={t('workloadPage.subtitle')}
        actions={
          <Link
            to="/work/tasks"
            className="bg-brand text-brand-text rounded-button inline-flex h-8 items-center px-3 text-xs font-medium"
          >
            {t('workloadPage.openBoard')}
          </Link>
        }
      />
      <PreviewNotice ns="teamLead" bodyKey="workloadPage.sampleBody" />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile
          tone="brand"
          icon={<Users aria-hidden="true" size={18} />}
          label={t('workloadPage.members')}
          value={String(rows.length)}
        />
        <StatTile
          icon={<ClipboardList aria-hidden="true" size={18} />}
          label={t('workloadPage.active')}
          value={String(active.length)}
          hint={t('workloadPage.unassignedHint', { count: unassigned.length })}
        />
        <StatTile
          icon={<AlertTriangle aria-hidden="true" size={18} />}
          label={t('workloadPage.overdue')}
          value={String(overdue.length)}
        />
      </div>

      <p className="text-text-muted text-sm">{t('workloadPage.method')}</p>

      {rows.length === 0 ? (
        <EmptyState
          icon={<Users aria-hidden="true" size={20} strokeWidth={1.75} />}
          title={t('workloadPage.emptyTitle')}
          body={t('workloadPage.emptyBody')}
        />
      ) : (
        <div className="border-border overflow-x-auto rounded-card border">
          <table className="w-full min-w-[46rem] border-collapse text-sm">
            <caption className="sr-only">{t('workloadPage.title')}</caption>
            <thead>
              <tr className="bg-surface-sunken border-border border-b">
                {['member', 'presence', 'open', 'high', 'overdue', 'nextDue', 'openWork'].map(
                  (key) => (
                    <th
                      key={key}
                      scope="col"
                      className="text-text-muted px-4 py-2.5 text-left font-medium"
                    >
                      {t(`workloadPage.col.${key}`)}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-border border-b last:border-0">
                  <th scope="row" className="px-4 py-3 text-left font-normal">
                    <span className="flex items-center gap-2.5">
                      <Avatar name={row.name} size="sm" />
                      <span>
                        <span className="block font-medium">{row.name}</span>
                        <span className="text-text-faint block text-xs">{row.site}</span>
                      </span>
                    </span>
                  </th>
                  <td className="px-4 py-3">
                    <Badge tone={PRESENCE_TONE[row.presence] ?? 'neutral'}>
                      {t(`teamToday.presence.${row.presence}`, { defaultValue: row.presence })}
                    </Badge>
                  </td>
                  <td className="tabular px-4 py-3">{row.openTasks}</td>
                  <td className="tabular px-4 py-3">{row.highTasks}</td>
                  <td className="tabular px-4 py-3">
                    {row.overdueTasks > 0 ? (
                      <span className="text-danger-text font-medium">{row.overdueTasks}</span>
                    ) : (
                      0
                    )}
                  </td>
                  <td className="tabular px-4 py-3">
                    {row.nextDue
                      ? formatDateAd(new Date(`${row.nextDue}T12:00:00Z`), { locale })
                      : t('workload.noDue')}
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      to={`/work/tasks?assignee=${row.id}`}
                      className="text-primary text-xs underline"
                    >
                      {t('workloadPage.viewTasks')}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-text-faint text-xs">{t('workloadPage.limit')}</p>
    </div>
  );
}
