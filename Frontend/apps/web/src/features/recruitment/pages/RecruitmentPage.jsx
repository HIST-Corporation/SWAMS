import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BriefcaseBusiness, CalendarClock, UserRoundCheck, Users } from 'lucide-react';
import { PageHeader, PreviewNotice, StatTile } from '@swams/ui';
import { InterviewsPanel } from '../components/InterviewsPanel.jsx';
import { JobsPanel } from '../components/JobsPanel.jsx';
import { PipelinePanel } from '../components/PipelinePanel.jsx';
import { useCandidates, useInterviews, useJobs } from '../hooks/useRecruitment.js';
import { usePeopleMeta } from '../../people/index.js';

const TABS = ['overview', 'jobs', 'pipeline', 'interviews'];

/**
 * `/recruitment` — HR's hiring workspace. Jobs, the candidate pipeline and
 * interviews share one store, so a hired candidate appears in the employee
 * directory through the employee store rather than as a separate person.
 * All writes are `recruitment.manage`; the mock API refuses them regardless of
 * what the UI renders.
 */
export function RecruitmentPage() {
  const { t } = useTranslation('recruitment');
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'overview';
  const jobs = useJobs();
  const candidates = useCandidates();
  const interviews = useInterviews();
  const meta = usePeopleMeta();

  const openJobs = jobs.rows.filter((job) => job.status === 'open').length;
  const activeCandidates = candidates.rows.filter(
    (row) => !['hired', 'rejected'].includes(row.stage),
  ).length;
  const upcoming = interviews.rows.filter((row) => row.status === 'scheduled').length;
  const offers = candidates.rows.filter((row) => row.stage === 'offer').length;

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <PageHeader title={t('title')} sub={t('subtitle')} />
      <PreviewNotice ns="recruitment" bodyKey="sampleBody" />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          tone="brand"
          icon={<BriefcaseBusiness aria-hidden="true" size={18} />}
          label={t('summary.openJobs')}
          value={String(openJobs)}
        />
        <StatTile
          icon={<Users aria-hidden="true" size={18} />}
          label={t('summary.candidates')}
          value={String(activeCandidates)}
        />
        <StatTile
          icon={<CalendarClock aria-hidden="true" size={18} />}
          label={t('summary.interviews')}
          value={String(upcoming)}
        />
        <StatTile
          icon={<UserRoundCheck aria-hidden="true" size={18} />}
          label={t('summary.offers')}
          value={String(offers)}
        />
      </div>

      <div className="border-border flex gap-1 overflow-x-auto border-b" role="tablist" aria-label={t('tabsLabel')}>
        {TABS.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setParams({ tab: key })}
            className={`rounded-t-input shrink-0 px-3 py-2 text-sm font-medium ${
              tab === key
                ? 'border-primary bg-primary-soft text-primary border-b-2'
                : 'text-text-muted hover:text-text'
            }`}
          >
            {t(`tabs.${key}`)}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'overview' ? <PipelinePanel /> : null}
        {tab === 'jobs' ? <JobsPanel meta={meta} /> : null}
        {tab === 'pipeline' ? <PipelinePanel /> : null}
        {tab === 'interviews' ? <InterviewsPanel /> : null}
      </div>
    </div>
  );
}
