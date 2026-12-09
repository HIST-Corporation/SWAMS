import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, PageHeader, PreviewNotice } from '@swams/ui';
import { AuditTab } from './AuditTab.jsx';
import { EmployeesTab } from './EmployeesTab.jsx';
import { PayslipsTab } from './PayslipsTab.jsx';
import { ProcessingTab } from './ProcessingTab.jsx';
import { ReportsTab } from './ReportsTab.jsx';
import { SettingsTab } from './SettingsTab.jsx';
import { StructuresTab } from './StructuresTab.jsx';

const TABS = ['processing', 'structures', 'employees', 'payslips', 'reports', 'settings', 'audit'];

/**
 * HR's payroll workspace. HR (`payroll.manage`) runs the workflow; the owner
 * (`payroll.view`, organization scope) reads the same screens without action
 * buttons. Every write is re-checked by the mock API.
 */
export function PayrollWorkspace({ canManage }) {
  const { t } = useTranslation('payroll');
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'processing';

  return (
    <div className="mx-auto grid max-w-page gap-5">
      <PageHeader
        title={t('workspace.title')}
        sub={t('workspace.subtitle')}
        actions={<Badge tone={canManage ? 'success' : 'info'}>{canManage ? t('workspace.manager') : t('workspace.viewer')}</Badge>}
      />
      <PreviewNotice badgeKey="preview.payrollBadge" bodyKey="preview.payrollBody" />
      {!canManage ? <p className="text-text-muted text-sm">{t('readOnly')}</p> : null}

      <div className="border-border flex flex-wrap gap-1 border-b md:flex-nowrap md:overflow-x-auto" role="tablist" aria-label={t('workspace.tabsLabel')}>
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
        {tab === 'processing' ? <ProcessingTab canManage={canManage} /> : null}
        {tab === 'structures' ? <StructuresTab canManage={canManage} /> : null}
        {tab === 'employees' ? <EmployeesTab /> : null}
        {tab === 'payslips' ? <PayslipsTab /> : null}
        {tab === 'reports' ? <ReportsTab /> : null}
        {tab === 'settings' ? <SettingsTab canManage={canManage} /> : null}
        {tab === 'audit' ? <AuditTab /> : null}
      </div>
    </div>
  );
}
