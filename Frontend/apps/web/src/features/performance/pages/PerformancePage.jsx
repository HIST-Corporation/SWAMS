import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { ClipboardList, Target, Timer } from 'lucide-react';
import { can } from '@swams/permissions';
import { PageHeader, PreviewNotice, StatTile } from '@swams/ui';
import { useSession } from '../../../hooks/useSession.js';
import { usePeople } from '../../people/index.js';
import { CyclesPanel } from '../components/CyclesPanel.jsx';
import { GoalsPanel } from '../components/GoalsPanel.jsx';
import { ReviewsPanel } from '../components/ReviewsPanel.jsx';
import { usePerformance } from '../hooks/usePerformance.js';

const TABS = ['cycles', 'goals', 'reviews'];

/**
 * `/performance` — HR's appraisal administration. Cycles and goals are HR
 * administration; the review itself belongs to the assigned manager, so this
 * screen never edits a rating. `users.manage` gates the route and the API.
 */
export function PerformancePage() {
  const { t, i18n } = useTranslation('performance');
  const { principal } = useSession();
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'cycles';
  const { cycles, goals, reviews, isLoading, error, refetch } = usePerformance({
    enabled: can(principal, 'users.manage'),
  });
  const people = usePeople({ status: 'active' });
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  const openReviews = useMemo(
    () => reviews.filter((review) => ['pending', 'in_progress'].includes(review.status)).length,
    [reviews],
  );

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <PageHeader title={t('title')} sub={t('subtitle')} />
      <PreviewNotice ns="performance" bodyKey="sampleBody" />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile
          tone="brand"
          icon={<Timer aria-hidden="true" size={18} />}
          label={t('summary.active')}
          value={String(cycles.filter((cycle) => cycle.status === 'active').length)}
        />
        <StatTile
          icon={<Target aria-hidden="true" size={18} />}
          label={t('summary.goals')}
          value={String(goals.length)}
        />
        <StatTile
          icon={<ClipboardList aria-hidden="true" size={18} />}
          label={t('summary.pending')}
          value={String(openReviews)}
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
        {tab === 'cycles' ? (
          <CyclesPanel cycles={cycles} isLoading={isLoading} error={error} refetch={refetch} locale={locale} />
        ) : null}
        {tab === 'goals' ? (
          <GoalsPanel
            goals={goals}
            cycles={cycles}
            employees={people.rows}
            isLoading={isLoading}
            error={error}
            refetch={refetch}
          />
        ) : null}
        {tab === 'reviews' ? (
          <ReviewsPanel
            reviews={reviews}
            cycles={cycles}
            employees={people.rows}
            isLoading={isLoading}
            error={error}
            refetch={refetch}
            locale={locale}
          />
        ) : null}
      </div>
    </div>
  );
}
