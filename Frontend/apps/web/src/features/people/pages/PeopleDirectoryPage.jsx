import { useMemo, useState } from 'react';
import { Download, UserPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { can } from '@swams/permissions';
import { Button, PageHeader, PreviewNotice, useToast } from '@swams/ui';
import { useSession } from '../../../hooks/useSession.js';
import { mockBacked } from '../../../mocks/index.js';
import { csvCell } from '../../../lib/csv.js';
import { triggerBlobDownload } from '../../../lib/download.js';
import { EmployeeFilters } from '../components/EmployeeFilters.jsx';
import { EmployeeTable } from '../components/EmployeeTable.jsx';
import { EmployeeFormDialog } from '../components/EmployeeFormDialog.jsx';
import { usePeople, usePeopleMeta } from '../hooks/usePeople.js';

const EMPTY_FILTERS = { q: '', dept: '', team: '', status: '', type: '' };

/**
 * `/people` — the HR employee directory. Search, filter, export the rows on
 * screen, and create a person. Mutations are gated by `users.manage` in the UI
 * AND in the mock API; a read-only session sees the directory without buttons.
 */
export function PeopleDirectoryPage() {
  const { t, i18n } = useTranslation('people');
  const { toast } = useToast();
  const { principal } = useSession();
  const canManage = can(principal, 'users.manage');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [creating, setCreating] = useState(false);

  const meta = usePeopleMeta();
  const people = usePeople(filters);

  const csv = useMemo(() => {
    if (people.rows.length === 0) return '';
    const columns = ['employeeId', 'name', 'email', 'dept', 'team', 'designationKey', 'type', 'joinDate', 'status'];
    const rows = people.rows.map((row) => ({
      employeeId: row.employeeId,
      name: row.name,
      email: row.email,
      dept: row.dept,
      team: row.team,
      designationKey: row.designationKey,
      type: row.employmentType,
      joinDate: row.joinDate,
      status: row.status,
    }));
    return [
      columns.join(','),
      ...rows.map((row) => columns.map((key) => csvCell(row[key])).join(',')),
    ].join('\r\n');
  }, [people.rows]);

  const onExport = () => {
    if (!csv) return;
    const date = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `swams-employees-${date}.csv`,
    );
  };

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <PageHeader
        title={t('directory.title')}
        sub={t('directory.subtitle')}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={onExport} disabled={people.rows.length === 0}>
              <Download aria-hidden="true" size={15} strokeWidth={1.75} />
              {t('directory.export')}
            </Button>
            {canManage ? (
              <Button size="sm" onClick={() => setCreating(true)}>
                <UserPlus aria-hidden="true" size={15} strokeWidth={1.75} />
                {t('directory.add')}
              </Button>
            ) : null}
          </>
        }
      />

      {/* Only a mock build serves sample records, so only it claims to. */}
      {mockBacked ? <PreviewNotice ns="people" bodyKey="directory.sampleBody" /> : null}

      <p role="status" className="text-text-faint -mt-2 text-xs">
        {t('directory.count', { count: people.total })}
      </p>

      <EmployeeFilters
        value={filters}
        meta={meta}
        onChange={setFilters}
        onReset={() => setFilters(EMPTY_FILTERS)}
      />

      <EmployeeTable
        rows={people.rows}
        isLoading={people.isLoading}
        error={people.error}
        onRetry={people.refetch}
      />

      {creating ? (
        <EmployeeFormDialog
          open
          person={null}
          meta={meta}
          onClose={() => setCreating(false)}
          onSaved={(_person, message, options) => {
            if (!options?.keepOpen) setCreating(false);
            toast({ title: message, variant: 'success' });
          }}
        />
      ) : null}

      <p className="text-text-faint text-xs">
        {t('directory.localeNote', { locale: i18n.language })}
      </p>
    </div>
  );
}
