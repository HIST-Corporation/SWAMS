import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { BarChart3, Calendar, CalendarDays, Download, FileText } from 'lucide-react';
import { Button, Card, CardTitle, ErrorState, PageHeader, PreviewNotice, Skeleton } from '@swams/ui';
import { formatDateAd, nepalParts } from '@swams/i18n';
import {
  BenchmarkTable,
  OrgTrendChart,
  TodayMeetings,
  buildOrgSnapshotCsv,
  useOrgDashboard,
  useOwnerDashboard,
} from '../../dashboard/index.js';
import { useSession } from '../../../hooks/useSession.js';
import { triggerBlobDownload } from '../../../lib/download.js';
import { DepartmentScorecard } from '../components/DepartmentScorecard.jsx';
import { ExecutiveKpis } from '../components/ExecutiveKpis.jsx';
import { MetricNotes } from '../components/MetricNotes.jsx';
import { OrgHealth } from '../components/OrgHealth.jsx';

/**
 * `/executive` — the executive workspace (owner, `executive.read`).
 *
 * It answers four questions in order: how the company is doing, what needs a
 * leadership look, which department is off target, and what the numbers mean.
 * Every figure comes from two published endpoints — the organization dashboard
 * and the organization summary — so this screen cannot contradict the boards
 * that HR and managers read.
 *
 * Deliberately absent: financials, strategy records, risk register and an
 * approval queue. The repository holds no such records, and a demo must not
 * invent them. The page states that limit in its metric notes.
 */
export function ExecutivePage() {
  const { t, i18n } = useTranslation('executive');
  const { t: tc } = useTranslation();
  const { t: td } = useTranslation('dashboard');
  const { user } = useSession();
  const board = useOrgDashboard();
  const summary = useOwnerDashboard();
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';
  const now = new Date();
  const { hours } = nepalParts(now);
  const greetingKey =
    hours < 12
      ? 'home.greetingMorning'
      : hours < 17
        ? 'home.greetingAfternoon'
        : 'home.greetingEvening';

  if (board.isLoading || summary.isLoading) return <ExecutiveSkeleton />;

  const error = board.error ?? summary.error;
  if (error) {
    return (
      <ErrorState
        message={error.message}
        requestId={error.requestId}
        onRetry={() => {
          board.refetch();
          summary.refetch();
        }}
      />
    );
  }

  if (!board.board) {
    return <ErrorState message={tc('state.error')} onRetry={board.refetch} />;
  }

  const data = board.board;
  const target = data.trend?.target ?? null;
  const headcounts = Object.fromEntries(
    (summary.board?.departments ?? []).map((dept) => [dept.id, dept.headcount]),
  );

  /** A real file of the figures this screen states — this page owns them. */
  const onExport = () => {
    const asOf = data.asOf ?? new Date().toISOString().slice(0, 10);
    const csv = buildOrgSnapshotCsv(data, td, { asOf });
    triggerBlobDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `swams-executive-${asOf}.csv`,
    );
  };

  return (
    <div className="grid gap-6">
      <PageHeader
        title={t('page.greeting', {
          greeting: tc(greetingKey),
          name: user?.name ?? '',
        })}
        sub={`${t('page.subtitle')} · ${t('page.asOf', {
          date: formatDateAd(now, { locale }),
        })}`}
        actions={
          <Button variant="secondary" size="sm" onClick={onExport}>
            <Download aria-hidden="true" size={15} strokeWidth={1.75} />
            {tc('home.export')}
          </Button>
        }
      />

      <PreviewNotice />

      <ExecutiveKpis board={data} />

      <div className="grid items-stretch gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <OrgHealth board={data} approvals={summary.board?.approvals} target={target} />
        <QuickActions />
      </div>

      <DepartmentScorecard
        departments={data.departments ?? []}
        headcounts={headcounts}
        target={target}
      />

      <div className="grid items-stretch gap-5 lg:grid-cols-2">
        <OrgTrendChart />
        <BenchmarkTable />
      </div>

      <TodayMeetings />

      <MetricNotes asOf={data.asOf} />
    </div>
  );
}

/** The leadership shortcuts this role can actually open. */
function QuickActions() {
  const { t } = useTranslation('executive');
  const links = [
    { to: '/reports', label: t('actions.reports'), Icon: FileText },
    { to: '/analytics', label: t('actions.analytics'), Icon: BarChart3 },
    { to: '/meetings', label: t('actions.meetings'), Icon: CalendarDays },
    { to: '/calendar', label: t('actions.calendar'), Icon: Calendar },
  ];

  return (
    <Card aria-labelledby="exec-actions" className="content-start">
      <CardTitle id="exec-actions">{t('actions.title')}</CardTitle>
      <ul className="grid gap-1">
        {links.map(({ to, label, Icon }) => (
          <li key={to}>
            <Link
              to={to}
              className="text-text hover:bg-surface-sunken focus-visible:ring-primary -mx-2 flex items-center gap-2.5 rounded-input px-2 py-2.5 text-sm focus-visible:ring-2 focus-visible:outline-none"
            >
              <Icon aria-hidden="true" size={16} strokeWidth={1.75} className="text-primary" />
              <span className="min-w-0 flex-1">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Loading state: the page's real shape, not a spinner. */
function ExecutiveSkeleton() {
  return (
    <div className="grid gap-6" aria-busy="true">
      <Skeleton className="h-9 w-72" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((n) => (
          <Skeleton key={n} block className="h-36 rounded-card" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Skeleton block className="h-56 rounded-card" />
        <Skeleton block className="h-56 rounded-card" />
      </div>
      <Skeleton block className="h-64 rounded-card" />
    </div>
  );
}
