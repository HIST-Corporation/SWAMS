import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { BookOpen, FileText, Timer } from 'lucide-react';
import { can } from '@swams/permissions';
import { PageHeader, PreviewNotice, StatTile } from '@swams/ui';
import { useSession } from '../../../hooks/useSession.js';
import { ExpiryPanel } from '../components/ExpiryPanel.jsx';
import { PoliciesList } from '../components/PoliciesList.jsx';
import { TemplatesPanel } from '../components/TemplatesPanel.jsx';
import { usePolicies } from '../hooks/usePolicies.js';

const TABS = ['policies', 'templates', 'expiry'];
const DAY = 24 * 60 * 60 * 1000;
const TODAY = new Date().toISOString().slice(0, 10);

/**
 * `/policies` — HR policy records and templates. Records are text metadata in
 * the mock (no file storage); publishing and archiving are explicit, and an
 * archived record keeps its history. `users.manage` gates the route and API.
 */
export function PoliciesPage() {
  const { t, i18n } = useTranslation('policies');
  const { principal } = useSession();
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'policies';
  const { policies, templates, isLoading, error, refetch } = usePolicies({
    enabled: can(principal, 'users.manage'),
  });
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  const due = useMemo(() => {
    return policies.filter((policy) => {
      if (policy.status !== 'published' || !policy.reviewDue) return false;
      const diff = Date.parse(policy.reviewDue) - Date.parse(TODAY);
      return diff <= 60 * DAY;
    }).length;
  }, [policies]);

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <PageHeader title={t('title')} sub={t('subtitle')} />
      <PreviewNotice ns="policies" bodyKey="sampleBody" />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile
          tone="brand"
          icon={<BookOpen aria-hidden="true" size={18} />}
          label={t('summary.published')}
          value={String(policies.filter((policy) => policy.status === 'published').length)}
        />
        <StatTile
          icon={<Timer aria-hidden="true" size={18} />}
          label={t('summary.due')}
          value={String(due)}
        />
        <StatTile
          icon={<FileText aria-hidden="true" size={18} />}
          label={t('summary.templates')}
          value={String(templates.length)}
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
        {tab === 'policies' ? (
          <PoliciesList policies={policies} isLoading={isLoading} error={error} refetch={refetch} locale={locale} />
        ) : null}
        {tab === 'templates' ? (
          <TemplatesPanel templates={templates} isLoading={isLoading} error={error} refetch={refetch} locale={locale} />
        ) : null}
        {tab === 'expiry' ? <ExpiryPanel policies={policies} locale={locale} /> : null}
      </div>
    </div>
  );
}
