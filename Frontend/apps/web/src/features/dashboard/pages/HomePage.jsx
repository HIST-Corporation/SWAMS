import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { ChevronRight, Fingerprint } from 'lucide-react';
import { Card, CardTitle, ErrorState, PageHeader, PreviewNotice, Skeleton } from '@swams/ui';
import { formatDateAd, nepalParts } from '@swams/i18n';
import { PunchCard } from '../../attendance/index.js';
import { useSession } from '../../../hooks/useSession.js';
import { dashboardView } from '../utils/scope.js';
import { DepartmentBars } from '../components/DepartmentBars.jsx';
import { DepartmentWork } from '../components/DepartmentWork.jsx';
import { KpiRow } from '../components/KpiRow.jsx';
import { NeedsYou } from '../components/NeedsYou.jsx';
import { OrgTrendChart } from '../components/OrgTrendChart.jsx';
import { SessionBand } from '../components/SessionBand.jsx';
import { StaffBoard } from '../components/StaffBoard.jsx';
import { TeamLeadBoard } from '../components/TeamLeadBoard.jsx';
import { TeamNow } from '../components/TeamNow.jsx';
import { TodayTasks } from '../components/TodayTasks.jsx';
import { UpcomingEvents } from '../components/UpcomingEvents.jsx';
import { WeekChart } from '../components/WeekChart.jsx';
import { WorkforcePanel } from '../components/WorkforcePanel.jsx';
import {
  useHrDashboard,
  useManagerDashboard,
} from '../hooks/useDashboard.js';

/**
 * Home — role-specific dashboard panels per role (owner, hr, manager, team-lead, team, staff).
 * `#page-dashboard`), with two variants:
 *
 *   reviewer (manager / HR)   the prototype's composed board:
 *                             `.page-header` (Export + Clock in/out)
 *                             `.dash-composed` `1fr 300px` — the `.grid-4` KPI
 *                             row over the trend + department charts on the
 *                             left, the tall `.panel-lavender` workforce
 *                             panel spanning on the right (it collapses under
 *                             1100px, as the prototype does)
 *                             `.grid-2` — AI insights beside today's meetings
 *                             the Industry Benchmark table
 *                             then the app's own punch card, today's tasks,
 *                             the coming-up rail and "Needs you"
 *   staff                     the personal board: this week's hours, leave
 *                             left, what is due, the punch card and the rail
 *   team lead                 the team board (six-role model): personal
 *                             widgets plus "Team now" and the corrections
 *                             queue they can act on — never the org-wide
 *                             panels (dashboardView, utils/scope.js)
 *
 * Both variants own one payload each and compose widgets that each render their
 * own loading / error / empty state, so this page never branches on data.
 *
 * TWO THINGS THE PROTOTYPE DOES THAT WE DO NOT FAKE:
 *  - the insights and the benchmark moved to /executive with the rest of the
 *    company board, so the owner's Home never states an org figure twice;
 *  - the Export of the company figures lives there too, beside the screen that
 *    owns them (9.6: the file states what the screen shows).
 *
 * The reviewer's org figures come from `GET /org/dashboard`; the team board
 * (`GET /attendance/team`) belongs to /attendance/team and describes the
 * reviewer's own team, so the two never appear on one screen.
 */
export function HomePage() {
  const { t, i18n } = useTranslation();
  const { entitlements, principal, user } = useSession();
  // Six compositions (six-role model): owner, hr, manager, team-lead, team,
  // personal — see utils/scope.js for the mapping.
  const view = dashboardView(principal);
  const isOwner = view === 'owner';
  const isHr = view === 'hr';
  const isManager = view === 'manager';
  const isTeamLead = view === 'team-lead';
  // The company board belongs to /executive now. Home keeps the org payload
  // only for HR and managers; the owner's Home is their own day plus one link.
  const canReview = isHr || isManager;
  const isOrgView = canReview;
  const isTeam = view === 'team';
  const has = (key) => entitlements.includes(key);
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  const now = new Date();
  const { hours } = nepalParts(now);
  const greetingKey =
    hours < 12
      ? 'home.greetingMorning'
      : hours < 17
        ? 'home.greetingAfternoon'
        : 'home.greetingEvening';

  return (
    <div className="grid gap-6">
      <PageHeader
        title={t('home.greetingWith', {
          greeting: t(greetingKey),
          name: user?.name ?? '',
        })}
        sub={t(isOwner ? 'home.ownerTagline' : 'home.tagline', {
          date: formatDateAd(now, { locale }),
        })}
        actions={
          <Link
            to="/attendance"
            className="bg-brand text-brand-text rounded-button duration-feedback inline-flex h-8 items-center gap-2 px-3 text-xs font-medium transition-all hover:brightness-110"
          >
            <Fingerprint aria-hidden="true" size={15} strokeWidth={1.75} />
            {t('home.clockAction')}
          </Link>
        }
      />

      {canReview ? <PreviewNotice badgeKey="home.sampleBadge" bodyKey="home.sampleBody" /> : null}

      {/* Today's live session — the clock-in moment and its running time, above
          the org and staff boards so it is never one scroll away. */}
      <SessionBand />

      {/* .dash-composed — the prototype's `grid-template-columns: 1fr 300px`.
          The 300px rail is reserved only when the reviewer's workforce panel will
          actually render: a staff session has no panel, and an empty fixed track
          left the KPI row and the role board 320px short of the page, a ragged
          edge with a third of the screen blank. */}
      <div
        className={`grid items-stretch gap-5 ${
          canReview ? 'xl:grid-cols-[minmax(0,1fr)_300px]' : ''
        }`}
      >
        <div className="grid gap-5">
          <KpiRow canReview={canReview} tasksEnabled={has('tasks')} />

          {/* The persona's own board — the panel the prototype's staff login
              promises ("each role is its own account"). Staff only: an HR
              reviewer's queue lives on the org board above, and the component
              renders nothing without a staff session. */}
          {!canReview ? <StaffBoard /> : null}

          {/* Role-scoped panels — each role renders its own dashboard structure. */}
          {isOwner ? (
            <ExecutiveEntry />
          ) : isHr ? (
            <HrPanel />
          ) : isManager ? (
            <ManagerPanel />
          ) : isTeamLead ? (
            <TeamLeadBoard />
          ) : (
            <div className="grid items-stretch gap-5 lg:grid-cols-2">
              <WeekChart />
              <ComingUpCard />
            </div>
          )}
        </div>

        {canReview ? <WorkforcePanel /> : null}
      </div>

      {/* The manager keeps the department charts. The owner's company stack
          (KPI board, departments, trend, benchmark, meetings) moved to
          /executive, so no org figure renders twice. */}
      {isManager ? (
        <div className="grid items-stretch gap-5 lg:grid-cols-2">
          <OrgTrendChart />
          <DepartmentBars />
        </div>
      ) : null}

      <div className="grid items-stretch gap-5 lg:grid-cols-2">
        <PunchCard />
        <TasksCard enabled={has('tasks')} />
      </div>

      {/* "Team now" — team views only; an owner's own day does not repeat it. */}
      {!isOrgView && !isOwner ? <TeamNow /> : null}

      {/* Corrections/approvals queue for team-lead and team scopes. */}
      {(isTeam || isTeamLead) ? <NeedsYou /> : null}

      {isOrgView ? (
        <div className="grid items-stretch gap-5 lg:grid-cols-2">
          <ComingUpCard />
          <NeedsYou />
        </div>
      ) : null}

      {/* The owner has no approval queue (`leave.approve` is not theirs), so a
          "Needs you" card there could only ever say "Nothing needs you today". */}
      {isOwner ? <ComingUpCard /> : null}
    </div>
  );
}

/** The prototype's tinted events rail, in a titled card. */
function ComingUpCard() {
  const { t } = useTranslation('dashboard');

  return (
    <Card className="grid content-start gap-3">
      <CardTitle>{t('events.title')}</CardTitle>
      <UpcomingEvents bare />
    </Card>
  );
}

/**
 * Today's tasks in a titled card. The list used to render bare in the grid,
 * so it arrived as an unlabelled stack of rows beside the punch card — a reader
 * had no way to tell what the rows were (8.9: every section names itself).
 */
function TasksCard({ enabled }) {
  const { t } = useTranslation('dashboard');

  if (!enabled) return null;

  return (
    <Card className="grid content-start gap-3">
      <CardTitle>{t('tasks.title')}</CardTitle>
      <TodayTasks enabled bare />
    </Card>
  );
}

/** HR dashboard panel — action queue + on-leave today (owns its query). */
function HrPanel() {
  const { t } = useTranslation('dashboard');
  const { isLoading, error, refetch, board } = useHrDashboard();

  if (isLoading) return <PanelSkeleton />;
  if (error) return <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} />;
  if (!board) return null;

  return (
    <div className="grid gap-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <StatCard title={t('hr.pendingLeave')} value={board.actionQueue.pendingLeave.length} caption={t('hr.approvals')} />
        <StatCard title={t('hr.pendingCorrections')} value={board.actionQueue.pendingCorrections.length} caption={t('hr.review')} />
        <StatCard title={t('hr.onLeaveToday')} value={board.presence.onLeaveToday.length} caption={t('hr.away')} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-card border-border bg-surface-raised border p-4">
          <div className="font-display text-xs font-semibold text-text-faint mb-2">{t('hr.approveLeave')}</div>
          {board.actionQueue.pendingLeave.length === 0 ? (
            <div className="mt-1 text-xs text-text-muted">{t('hr.emptyQueue')}</div>
          ) : (
            board.actionQueue.pendingLeave.map((item) => (
              <QueueRow key={item.id} item={item} to={`/leave?request=${item.id}`} t={t} />
            ))
          )}
        </div>
        <div className="rounded-card border-border bg-surface-raised border p-4">
          <div className="font-display text-xs font-semibold text-text-faint mb-2">{t('hr.reviewCorrections')}</div>
          {board.actionQueue.pendingCorrections.length === 0 ? (
            <div className="mt-1 text-xs text-text-muted">{t('hr.emptyQueue')}</div>
          ) : (
            board.actionQueue.pendingCorrections.map((item) => (
              <QueueRow key={item.id} item={item} to={`/attendance/corrections?request=${item.id}`} t={t} />
            ))
          )}
        </div>
      </div>
    </div>
  );
}

/** Manager dashboard panel — department capacity vs load (owns its query). */
function ManagerPanel() {
  const { t } = useTranslation('dashboard');
  const { isLoading, error, refetch, board } = useManagerDashboard();

  if (isLoading) return <PanelSkeleton />;
  if (error) return <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} />;
  if (!board) return null;

  const d = board.department;
  return (
    <div className="grid gap-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <StatCard title={t('mgr.headcount')} value={d.headcount} caption={t('mgr.team')} />
        <StatCard title={t('mgr.present')} value={d.present} caption={t('mgr.onSite')} />
        <StatCard title={t('mgr.rate')} value={d.rate + '%'} caption={t('mgr.attendanceRate')} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-card border-border bg-surface-raised p-4">
          <div className="font-display text-xs font-semibold text-text-faint mb-2">{t('mgr.approvals')}</div>
          <div className="mt-1 text-xs text-text-muted">{t('mgr.pendingLeave', { count: board.approvals.pendingLeave.length })}</div>
          <div className="mt-1 text-xs text-text-muted">{t('mgr.pendingCorrections', { count: board.approvals.pendingCorrections.length })}</div>
        </div>
        <div className="rounded-card border-border bg-surface-raised p-4">
          <div className="font-display text-xs font-semibold text-text-faint mb-2">{t('mgr.absentOnLeave')}</div>
          <div className="mt-1 text-xs text-text-muted">{t('mgr.absent', { count: d.absent })}</div>
          <div className="mt-1 text-xs text-text-muted">{t('mgr.onLeave', { count: d.onLeave })}</div>
          <div className="mt-1 text-xs text-text-muted">{t('mgr.late', { count: d.late })}</div>
        </div>
      </div>

      {/* Department work, people and quick actions — one level down from the
          aggregate above, composed from the board and directory endpoints. */}
      <DepartmentWork />
    </div>
  );
}

/**
 * The owner's Home is their own day, not a second company board. One card
 * points to the workspace that owns company figures, so the two screens can
 * never show the same numbers twice.
 */
function ExecutiveEntry() {
  const { t } = useTranslation('dashboard');

  return (
    <Card hover className="grid content-start gap-2">
      <CardTitle>{t('ownerWorkspace.title')}</CardTitle>
      <p className="text-text-muted text-sm">{t('ownerWorkspace.body')}</p>
      <Link
        to="/executive"
        className="text-primary inline-flex items-center gap-1 text-sm font-medium hover:underline"
      >
        {t('ownerWorkspace.action')}
        <ChevronRight aria-hidden="true" size={14} />
      </Link>
    </Card>
  );
}

/**
 * An action-queue row that opens the workflow it belongs to. The whole row is
 * the link: a count on the dashboard is useless if HR cannot reach the request.
 */
function QueueRow({ item, to, t }) {
  return (
    <Link
      to={to}
      className="border-border focus-visible:ring-primary -mx-2 flex items-center justify-between gap-3 rounded-input border-b px-2 py-3 last:border-0 hover:bg-surface-sunken focus-visible:outline-none focus-visible:ring-2"
    >
      <span className="min-w-0">
        <span className="text-text-muted block truncate text-xs">{item.title}</span>
        <span className="text-text-faint block text-xs">
          {new Date(item.createdAt).toLocaleDateString()}
        </span>
      </span>
      <span className="flex shrink-0 items-center gap-1 text-xs font-medium text-primary">
        {t('hr.open')}
        <ChevronRight aria-hidden="true" size={14} />
      </span>
    </Link>
  );
}

/** Role-scoped mini-card: title + value + caption. */
function StatCard({ title, value, caption }) {
  return (
    <div className="rounded-card border-border bg-surface-raised border p-5">
      <div className="font-display text-xs font-semibold text-text-faint">{title}</div>
      <div className="mt-3 font-display text-2xl leading-none font-bold tracking-tight text-text">{value}</div>
      <div className="mt-1 text-sm text-text-muted">{caption}</div>
    </div>
  );
}

/** Loading state for the role panels — matches KpiRow's skeleton. */
function PanelSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2" aria-busy="true">
      {Array.from({ length: 4 }, (_, i) => (
        <Skeleton key={i} block className="h-36 rounded-card" />
      ))}
    </div>
  );
}
