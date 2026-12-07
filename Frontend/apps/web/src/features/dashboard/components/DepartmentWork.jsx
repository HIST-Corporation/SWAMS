import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { can } from '@swams/permissions';
import { Avatar, Badge, Card, CardTitle, EmptyState, ErrorState, Skeleton } from '@swams/ui';
import { useSession } from '../../../hooks/useSession.js';
import { useManagerDashboard, useOrgDashboard } from '../hooks/useDashboard.js';
import { useTaskBoard } from '../../tasks/hooks/useTasks.js';
import { useTeamDirectory } from '../../team/hooks/useTeam.js';

/** Presence → badge tone; the word beside it carries the meaning (§8.9). */
const TONE = { in: 'success', late: 'warning', leave: 'info', out: 'neutral' };

/** Every action here already has a page; only the ones this session may open show. */
const ACTIONS = [
  { to: '/work/tasks', key: 'board', permission: 'tasks.manage' },
  { to: '/approvals', key: 'approvals', permission: 'leave.approve' },
  { to: '/team/workload', key: 'workload', permission: 'tasks.manage' },
  { to: '/attendance/team', key: 'attendance', permission: 'attendance.correct' },
  { to: '/reports', key: 'reports', permission: 'reports.read' },
  { to: '/meetings', key: 'meetings', permission: 'meetings.manage' },
];

/**
 * DepartmentWork — the manager's operational half of Home (§6.6, §10.1).
 *
 * Three panels over endpoints that already exist, no new contract:
 *  - the department's open work by lane, with what is late and blocked;
 *  - the people in the department with today's presence and their load;
 *  - quick actions, each gated on the permission the destination page enforces.
 *
 * Department scope is derived, not assumed: `GET /dashboard/manager` names the
 * session's department, `GET /org/dashboard` maps that id to its name, and
 * `GET /team` prints people with the department key, so a task counts only when
 * its assignee is one of those people. Tasks assigned outside the department
 * never appear, and nothing is invented when the department is empty.
 */
export function DepartmentWork() {
  const { t } = useTranslation('dashboard');
  const { t: tTasks } = useTranslation('tasks');
  const { principal } = useSession();
  const mgr = useManagerDashboard();
  const org = useOrgDashboard();
  const tasks = useTaskBoard();
  const team = useTeamDirectory();

  const error = mgr.error ?? tasks.error ?? team.error;
  if (mgr.isLoading || tasks.isLoading || team.isLoading) {
    return (
      <Card aria-busy="true">
        <Skeleton className="h-4 w-40" />
        <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {[0, 1, 2, 3].map((n) => (
            <Skeleton key={n} block className="h-16 rounded-input" />
          ))}
        </div>
      </Card>
    );
  }
  if (error) {
    return (
      <ErrorState
        message={error.message}
        requestId={error.requestId}
        onRetry={() => {
          mgr.refetch();
          tasks.refetch();
          team.refetch();
        }}
      />
    );
  }

  const deptId = mgr.board?.department?.id ?? null;
  const deptName = org.board?.departments?.find((dept) => dept.id === deptId)?.name ?? null;
  const deptKey = deptName ? deptName.toLowerCase() : null;
  const members = deptKey ? team.rows.filter((row) => row.dept === deptKey) : [];

  // One pass over the board: each member's open work, bucketed once, so lane
  // counts and late counts are not re-filtered per lane and per person.
  const byMember = new Map(members.map((member) => [member.id, []]));
  for (const task of tasks.rows) {
    const bucket = task.assignee ? byMember.get(task.assignee.id) : null;
    if (bucket) bucket.push(task);
  }
  const work = members.flatMap((member) => byMember.get(member.id));

  const today = mgr.board?.asOf ?? null;
  const isLate = (task) => Boolean(today && task.due && task.due < today);
  const blockedLane = tasks.lanes.find((lane) =>
    /blocked/i.test(`${lane.id} ${lane.name ?? ''}`),
  )?.id;

  const laneCount = new Map();
  let overdueCount = 0;
  let blockedCount = 0;
  for (const task of work) {
    laneCount.set(task.lane, (laneCount.get(task.lane) ?? 0) + 1);
    if (isLate(task)) overdueCount += 1;
    if (task.lane === blockedLane) blockedCount += 1;
  }

  const lanes = tasks.lanes
    .filter((lane) => lane.id !== 'done')
    .map((lane) => ({ ...lane, count: laneCount.get(lane.id) ?? 0 }));

  const people = members
    .map((member) => ({ ...member, late: byMember.get(member.id).filter(isLate).length }))
    .sort((a, b) => b.late - a.late || b.tasks - a.tasks || a.name.localeCompare(b.name));

  const actions = ACTIONS.filter((action) => can(principal, action.permission));

  return (
    <div className="grid gap-5">
      <Card aria-labelledby="dept-work-heading">
        <CardTitle id="dept-work-heading" className="mb-0">
          {t('mgr.work.title')}
        </CardTitle>
        <p className="text-text-muted mt-1 text-xs">{t('mgr.work.subtitle')}</p>

        {work.length === 0 ? (
          <p className="text-text-muted mt-4 text-sm">{t('mgr.work.empty')}</p>
        ) : (
          <>
            <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
              {lanes.map((lane) => (
                <div key={lane.id} className="border-border bg-surface-sunken rounded-input border px-3 py-2">
                  <dt className="text-text-faint truncate text-[11px] font-medium">
                    {lane.name ?? tTasks(`lanes.${lane.id}`, { defaultValue: lane.id })}
                  </dt>
                  <dd className="text-text metric mt-0.5 text-lg font-semibold">{lane.count}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Badge tone="warning">{t('mgr.work.overdueCount', { count: overdueCount })}</Badge>
              <Badge tone="danger">{t('mgr.work.blockedCount', { count: blockedCount })}</Badge>
              <span className="text-text-faint text-xs">
                {t('mgr.work.openCount', { count: work.length })}
              </span>
            </div>
          </>
        )}
      </Card>

      {/* `min-w-0`: a grid item's automatic minimum would let the table's
          min-width push the whole page wider than the phone. */}
      <Card aria-labelledby="dept-people-heading" className="min-w-0">
        <CardTitle id="dept-people-heading" className="mb-0">
          {t('mgr.people.title')}
        </CardTitle>
        <p className="text-text-muted mt-1 text-xs">{t('mgr.people.subtitle')}</p>

        {people.length === 0 ? (
          <div className="mt-4">
            <EmptyState title={t('mgr.people.empty')} />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[28rem] text-left text-sm">
              <thead>
                <tr className="text-text-faint text-[11px] uppercase tracking-wide">
                  <th scope="col" className="pb-2 font-semibold">{t('mgr.people.member')}</th>
                  <th scope="col" className="pb-2 font-semibold">{t('mgr.people.presence')}</th>
                  <th scope="col" className="pb-2 text-right font-semibold">{t('mgr.people.openTasks')}</th>
                  <th scope="col" className="pb-2 text-right font-semibold">{t('mgr.people.overdue')}</th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {people.map((person) => (
                  <tr key={person.id}>
                    <td className="py-2">
                      <span className="flex items-center gap-2">
                        <Avatar name={person.name} size="sm" />
                        <span className="truncate font-medium">{person.name}</span>
                      </span>
                    </td>
                    <td className="py-2">
                      <Badge tone={TONE[person.presence] ?? 'neutral'}>{t(`presence.${person.presence}`)}</Badge>
                    </td>
                    <td className="metric py-2 text-right">{person.tasks}</td>
                    <td className="metric py-2 text-right">{person.late}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {actions.length > 0 ? (
        <Card aria-labelledby="dept-actions-heading">
          <CardTitle id="dept-actions-heading" className="mb-0">
            {t('mgr.actions.title')}
          </CardTitle>
          <div className="mt-3 flex flex-wrap gap-2">
            {actions.map((action) => (
              <Link
                key={action.to}
                to={action.to}
                className="border-border bg-surface hover:bg-surface-sunken rounded-input border px-3 py-2 text-[13px] font-medium transition-colors duration-feedback"
              >
                {t(`mgr.actions.${action.key}`)}
              </Link>
            ))}
          </div>
        </Card>
      ) : null}
    </div>
  );
}
