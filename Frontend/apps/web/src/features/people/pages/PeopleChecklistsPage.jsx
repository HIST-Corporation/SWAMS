import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ClipboardCheck, ClipboardList, TimerOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import {
  Avatar,
  Badge,
  Checkbox,
  EmptyState,
  ErrorState,
  PageHeader,
  PreviewNotice,
  Skeleton,
  StatTile,
} from '@swams/ui';
import { shouldUseMock } from '../../../mocks/index.js';
import { ChecklistPanel } from '../components/ChecklistPanel.jsx';
import { useChecklistToggle } from '../hooks/useChecklistToggle.js';
import { useChecklists } from '../hooks/usePeople.js';

const TABS = ['onboarding', 'offboarding'];

/**
 * `/people/checklists` — the onboarding and offboarding register. Every row is
 * a checklist tied to one employee's lifecycle: joining, being hired from
 * recruitment or moving to notice starts it, and the outstanding items (and
 * their due dates) are visible per person. HR only (`users.manage`), enforced
 * by the mock API as well as the route guard.
 */
export function PeopleChecklistsPage() {
  const { t } = useTranslation('people');
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'onboarding';
  const [showCompleted, setShowCompleted] = useState(false);
  const [selectedId, setSelectedId] = useState(null);

  const { rows, isLoading, error, refetch } = useChecklists();
  const { pendingKey, toggleItem } = useChecklistToggle();

  const active = rows.filter((row) => row.status === 'in_progress');
  const overdue = active.reduce((total, row) => total + row.overdue, 0);
  const visible = rows.filter((row) => row.type === tab && (showCompleted || row.status === 'in_progress'));
  const selected = visible.find((row) => row.id === selectedId) ?? visible[0] ?? null;

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <PageHeader title={t('checklists.title')} sub={t('checklists.subtitle')} />
      {/* Only a mock build serves sample records, so only it claims to. */}
      {shouldUseMock() ? <PreviewNotice ns="people" bodyKey="checklists.sampleBody" /> : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile
          tone="brand"
          icon={<ClipboardList aria-hidden="true" size={18} />}
          label={t('checklists.summary.onboarding')}
          value={String(active.filter((row) => row.type === 'onboarding').length)}
        />
        <StatTile
          icon={<ClipboardCheck aria-hidden="true" size={18} />}
          label={t('checklists.summary.offboarding')}
          value={String(active.filter((row) => row.type === 'offboarding').length)}
        />
        <StatTile
          icon={<TimerOff aria-hidden="true" size={18} />}
          label={t('checklists.summary.overdue')}
          value={String(overdue)}
        />
      </div>

      <div
        className="border-border flex gap-1 overflow-x-auto border-b"
        role="tablist"
        aria-label={t('checklists.tabsLabel')}
      >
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
            {t(`checklists.types.${key}`)}
          </button>
        ))}
      </div>

      <label className="flex w-fit items-center gap-2 text-sm">
        <Checkbox
          checked={showCompleted}
          onCheckedChange={(value) => setShowCompleted(value === true)}
        />
        {t('checklists.showCompleted')}
      </label>

      {isLoading ? (
        <div className="grid gap-3" aria-busy="true">
          <Skeleton className="h-16 rounded-card" />
          <Skeleton block className="h-64 rounded-card" />
        </div>
      ) : error ? (
        <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} />
      ) : visible.length === 0 ? (
        <EmptyState
          icon={<ClipboardList aria-hidden="true" size={20} strokeWidth={1.75} />}
          title={t('checklists.emptyTitle')}
          body={t('checklists.emptyBody')}
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
          <ul
            aria-label={t('checklists.listLabel')}
            className="border-border divide-border divide-y overflow-hidden rounded-card border"
          >
            {visible.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  aria-current={selected?.id === row.id ? 'true' : undefined}
                  onClick={() => setSelectedId(row.id)}
                  className={`hover:bg-surface-sunken flex w-full items-center gap-3 px-3 py-3 text-left ${
                    selected?.id === row.id ? 'bg-primary-soft' : 'bg-surface'
                  }`}
                >
                  <Avatar name={row.person.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{row.person.name}</span>
                    <span className="text-text-faint tabular block text-xs">
                      {row.person.employeeId}
                      {' · '}
                      {t('checklists.progress', { done: row.done, total: row.total })}
                    </span>
                  </span>
                  {row.status === 'complete' ? (
                    <Badge tone="success">{t('checklists.status.complete')}</Badge>
                  ) : row.status === 'cancelled' ? (
                    <Badge tone="neutral">{t('checklists.status.cancelled')}</Badge>
                  ) : row.overdue > 0 ? (
                    <Badge tone="danger">{t('checklists.overdueCount', { count: row.overdue })}</Badge>
                  ) : (
                    <Badge tone="info">{t('checklists.outstandingCount', { count: row.outstanding })}</Badge>
                  )}
                </button>
              </li>
            ))}
          </ul>

          <div className="min-w-0">
            <ChecklistPanel
              checklist={selected}
              pendingKey={pendingKey}
              onToggle={(item, done) => toggleItem(selected, item, done)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
