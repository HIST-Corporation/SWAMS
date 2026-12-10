import { useTranslation } from 'react-i18next';
import { Download } from 'lucide-react';
import { Button, ErrorState, PageHeader, PreviewNotice, Skeleton } from '@swams/ui';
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
import { ProjectPortfolio } from '../components/ProjectPortfolio.jsx';

/**
 * `/executive` — the executive workspace (owner, `executive.read`).
 *
 * It answers five questions in order: how the company is doing, what needs a
 * leadership look, which department is off target, how the project portfolio
 * is delivering, and what the numbers mean. Every figure comes from published
 * endpoints — the organization dashboard, the organization summary and the
 * project portfolio — so this screen cannot contradict the boards that HR and
 * managers read. Navigation back to reports, analytics and meetings is the
 * sidebar's job; this page does not repeat it as a card of links.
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

      <OrgHealth board={data} approvals={summary.board?.approvals} target={target} />

      <DepartmentScorecard
        departments={data.departments ?? []}
        headcounts={headcounts}
        target={target}
      />

      <ProjectPortfolio />

      <div className="grid items-stretch gap-5 lg:grid-cols-2">
        <OrgTrendChart />
        <BenchmarkTable />
      </div>

      <TodayMeetings />

      <MetricNotes asOf={data.asOf} />
    </div>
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
      <Skeleton block className="h-56 rounded-card" />
      <Skeleton block className="h-64 rounded-card" />
      <Skeleton block className="h-64 rounded-card" />
    </div>
  );
}
