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

const COLUMNS = ['member', 'presence', 'open', 'high', 'overdue', 'nextDue', 'openWork'];
/** Columns the table only has room for once it is a tablet, not a phone. */
const WIDE_ONLY = new Set(['high', 'nextDue']);

/** One presence label, shared by the phone cards and the table. */
function Presence({ value }) {
  const { t } = useTranslation('teamLead');
  return (
    <Badge tone={PRESENCE_TONE[value] ?? 'neutral'}>
      {t(`teamToday.presence.${value}`, { defaultValue: value })}
    </Badge>
  );
}

/**
 * `/team/workload` — how work is distributed across the team lead's pod.
 *
 * Both sides are server-scoped: `GET /attendance/team` supplies the pod's
 * members and presence, `GET /tasks` the pod's tasks (the mock applies the same
 * team scope to both). The counts count tasks — they deliberately do NOT claim
 * a capacity percentage, because SWAMS has no stored effort or capacity model.
 * Every member opens the task board filtered to their work, where the lead can
 * actually reassign it.
 *
 * A phone reads one card per member (seven table columns do not survive 360px);
 * from `sm` up the same rows are a table, with the two secondary columns
 * appearing once the full set fits.
 */
export function TeamWorkloadPage() {
  const { t, i18n } = useTranslation('teamLead');
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';
  const attendance = useTeamAttendance();
  const board = useTaskBoard();

  const today = new Date().toISOString().slice(0, 10);

  const { rows, active, overdue, unassigned } = useMemo(() => {
    const isOverdue = (task) => Boolean(task.due && task.due < today);
    const active = (board.rows ?? []).filter((task) => task.lane !== 'done');
    const rows = (attendance.rows ?? [])
      .map((member) => {
        const mine = active.filter((task) => task.assignee?.id === member.id);
        return {
          ...member,
          openTasks: mine.length,
          highTasks: mine.filter((task) => task.priority === 'high').length,
          overdueTasks: mine.filter(isOverdue).length,
          nextDue:
            mine
              .map((task) => task.due)
              .filter(Boolean)
              .sort()[0] ?? null,
        };
      })
      .sort((a, b) => b.overdueTasks - a.overdueTasks || b.openTasks - a.openTasks);
    return {
      rows,
      active,
      overdue: active.filter(isOverdue),
      unassigned: active.filter((task) => !task.assignee),
    };
  }, [attendance.rows, board.rows, today]);

  const due = (row) =>
    row.nextDue
      ? formatDateAd(new Date(`${row.nextDue}T12:00:00Z`), { locale })
      : t('workload.noDue');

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
        <>
          <ul className="grid gap-3 sm:hidden">
            {rows.map((row) => (
              <li key={row.id} className="border-border bg-surface rounded-card border p-4">
                <div className="flex items-center gap-3">
                  <Avatar name={row.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{row.name}</span>
                    <span className="text-text-faint block text-xs">{row.site}</span>
                  </span>
                  <Presence value={row.presence} />
                </div>
                <dl className="text-text-muted mt-3 grid grid-cols-3 gap-2 text-xs">
                  <div>
                    <dt>{t('workloadPage.col.open')}</dt>
                    <dd className="text-text tabular font-medium">{row.openTasks}</dd>
                  </div>
                  <div>
                    <dt>{t('workloadPage.col.high')}</dt>
                    <dd className="text-text tabular font-medium">{row.highTasks}</dd>
                  </div>
                  <div>
                    <dt>{t('workloadPage.col.overdue')}</dt>
                    <dd
                      className={`tabular font-medium ${
                        row.overdueTasks > 0 ? 'text-danger-text' : 'text-text'
                      }`}
                    >
                      {row.overdueTasks}
                    </dd>
                  </div>
                </dl>
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-text-muted">
                    {t('workloadPage.col.nextDue')}
                    {': '}
                    {due(row)}
                  </span>
                  <Link
                    to={`/work/tasks?assignee=${row.id}`}
                    className="text-primary whitespace-nowrap underline"
                  >
                    {t('workloadPage.viewTasks')}
                  </Link>
                </div>
              </li>
            ))}
          </ul>

          <div className="border-border hidden overflow-x-auto rounded-card border sm:block">
            <table className="w-full border-collapse text-sm md:min-w-[40rem]">
              <caption className="sr-only">{t('workloadPage.title')}</caption>
              <thead>
                <tr className="bg-surface-sunken border-border border-b">
                  {COLUMNS.map((key) => (
                    <th
                      key={key}
                      scope="col"
                      className={`text-text-muted px-3 py-2.5 text-left font-medium sm:px-4 ${
                        WIDE_ONLY.has(key) ? 'hidden md:table-cell' : ''
                      }`}
                    >
                      {t(`workloadPage.col.${key}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="border-border border-b last:border-0">
                    <th scope="row" className="px-3 py-3 text-left font-normal sm:px-4">
                      <span className="flex items-center gap-2.5">
                        <Avatar name={row.name} size="sm" />
                        <span>
                          <span className="block font-medium">{row.name}</span>
                          <span className="text-text-faint block text-xs">{row.site}</span>
                        </span>
                      </span>
                    </th>
                    <td className="px-3 py-3 sm:px-4">
                      <Presence value={row.presence} />
                    </td>
                    <td className="tabular px-3 py-3 sm:px-4">{row.openTasks}</td>
                    <td className="tabular hidden px-3 py-3 md:table-cell sm:px-4">
                      {row.highTasks}
                    </td>
                    <td className="tabular px-3 py-3 sm:px-4">
                      {row.overdueTasks > 0 ? (
                        <span className="text-danger-text font-medium">{row.overdueTasks}</span>
                      ) : (
                        0
                      )}
                    </td>
                    <td className="tabular hidden px-3 py-3 md:table-cell sm:px-4">{due(row)}</td>
                    <td className="px-3 py-3 sm:px-4">
                      <Link
                        to={`/work/tasks?assignee=${row.id}`}
                        className="text-primary whitespace-nowrap text-xs underline"
                      >
                        {t('workloadPage.viewTasks')}
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      <p className="text-text-faint text-xs">{t('workloadPage.limit')}</p>
    </div>
  );
}
