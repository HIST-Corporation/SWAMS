import { useMemo, useState } from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { can } from '@swams/permissions';
import { Button, EmptyState, ErrorState, PageHeader, PreviewNotice, Skeleton } from '@swams/ui';
import { formatDateAd, formatMoney } from '@swams/i18n';
import { useSession } from '../../../hooks/useSession.js';
import { csvCell } from '../../../lib/csv.js';
import { triggerBlobDownload } from '../../../lib/download.js';
import { usePeople, usePersonDocuments } from '../../people/index.js';
import { useCandidates, useJobs } from '../../recruitment/index.js';
import { useOrgCompensation, useStructures } from '../../payroll/index.js';

const TYPES = ['workforce', 'recruitment', 'payroll', 'documents'];

/** Column order is shared by the table and the CSV, so they cannot disagree. */
const COLUMNS = {
  workforce: ['employee', 'employeeId', 'dept', 'status', 'type', 'joinDate'],
  recruitment: ['role', 'dept', 'openings', 'candidates', 'hired'],
  payroll: ['employee', 'structure', 'basic', 'effectiveFrom'],
  documents: ['document', 'employee', 'category', 'expiry'],
};

const NUMERIC = new Set(['openings', 'candidates', 'hired', 'basic']);

/**
 * `/reports/hr` — HR's reporting surface. Every row comes from the owning
 * feature's public hook (people, recruitment, payroll), and the CSV is built
 * from the exact rows on screen. Route-gated by `users.manage`, because the
 * payroll report contains salary data that `reports.read` alone must not reveal.
 */
export function HrReportsPage() {
  const { t, i18n } = useTranslation('reports');
  const { t: tp } = useTranslation('people');
  const { t: tr } = useTranslation('recruitment');
  const { principal } = useSession();
  const enabled = can(principal, 'users.manage');
  const [type, setType] = useState('workforce');
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  const people = usePeople({}, { enabled });
  const documents = usePersonDocuments({}, { enabled });
  const jobs = useJobs({ enabled });
  const candidates = useCandidates({}, { enabled });
  const compensation = useOrgCompensation({ enabled });
  const structures = useStructures({ enabled });

  const loading =
    people.isLoading || documents.isLoading || jobs.isLoading || candidates.isLoading ||
    compensation.isLoading || structures.isLoading;
  const error =
    people.error || documents.error || jobs.error || candidates.error ||
    compensation.error || structures.error;

  const rows = useMemo(() => {
    if (type === 'workforce') {
      return people.rows.map((row) => ({
        employee: row.name,
        employeeId: row.employeeId,
        dept: tp(`departments.${row.dept}`, { defaultValue: row.dept }),
        status: tp(`status.${row.status}`, { defaultValue: row.status }),
        type: tp(`employmentType.${row.employmentType}`, { defaultValue: row.employmentType }),
        joinDate: row.joinDate,
      }));
    }
    if (type === 'recruitment') {
      return jobs.rows.map((job) => {
        const list = candidates.rows.filter((candidate) => candidate.jobId === job.id);
        return {
          role: tr(`jobTitles.${job.titleKey}`, { defaultValue: job.titleKey }),
          dept: tp(`departments.${job.dept}`, { defaultValue: job.dept }),
          openings: job.openings,
          candidates: list.length,
          hired: list.filter((candidate) => candidate.stage === 'hired').length,
        };
      });
    }
    if (type === 'payroll') {
      return compensation.rows.map((row) => {
        const structure = structures.rows.find((item) => item.id === row.structureId);
        return {
          employee: row.employee.name,
          structure: structure?.name ?? row.structureId,
          basic: row.basic,
          effectiveFrom: row.effectiveFrom,
        };
      });
    }
    return documents.rows.map((doc) => ({
      document: doc.name,
      employee: doc.employee.name,
      category: tp(`documents.categories.${doc.category}`, { defaultValue: doc.category }),
      expiry: doc.expiresAt ?? '—',
    }));
  }, [type, people.rows, jobs.rows, candidates.rows, compensation.rows, structures.rows, documents.rows, tp, tr]);

  const value = (key, row) => {
    if (key === 'basic') return formatMoney(row.basic, { locale });
    if (key === 'joinDate') return formatDateAd(new Date(row.joinDate), { locale });
    return String(row[key] ?? '—');
  };

  const onExport = () => {
    if (rows.length === 0) return;
    const columns = COLUMNS[type];
    const csv = [
      columns.join(','),
      ...rows.map((row) => columns.map((key) => csvCell(row[key])).join(',')),
    ].join('\r\n');
    const date = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(
      new Blob([csv], { type: 'text/csv;charset=utf-8' }),
      `swams-hr-${type}-${date}.csv`,
    );
  };

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <PageHeader
        title={t('hr.title')}
        sub={t('hr.subtitle')}
        actions={
          <Button variant="secondary" size="sm" onClick={onExport} disabled={rows.length === 0}>
            <Download aria-hidden="true" size={15} strokeWidth={1.75} />
            {t('hr.export')}
          </Button>
        }
      />
      <PreviewNotice ns="reports" badgeKey="hr.previewBadge" bodyKey="hr.sampleBody" />

      <div className="border-border flex gap-1 overflow-x-auto border-b" role="tablist" aria-label={t('hr.title')}>
        {TYPES.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={type === key}
            onClick={() => setType(key)}
            className={`rounded-t-input shrink-0 px-3 py-2 text-sm font-medium ${
              type === key
                ? 'border-primary bg-primary-soft text-primary border-b-2'
                : 'text-text-muted hover:text-text'
            }`}
          >
            {t(`hr.types.${key}`)}
          </button>
        ))}
      </div>

      {loading ? <Skeleton block className="h-40 rounded-card" /> : null}
      {error ? <ErrorState message={error.message} requestId={error.requestId} /> : null}
      {!loading && !error && rows.length === 0 ? (
        <EmptyState
          icon={<FileSpreadsheet aria-hidden="true" size={20} />}
          title={t('hr.emptyTitle')}
          body={t('hr.emptyBody')}
        />
      ) : null}

      {!loading && !error && rows.length > 0 ? (
        <>
          <p className="text-text-faint text-xs">{t('hr.count', { count: rows.length })}</p>
          <div className="border-border overflow-x-auto rounded-card border">
            <table className="w-full min-w-[44rem] border-collapse text-sm">
              <caption className="sr-only">{t(`hr.types.${type}`)}</caption>
              <thead>
                <tr className="border-border bg-surface-sunken border-b">
                  {COLUMNS[type].map((column) => (
                    <th
                      key={column}
                      scope="col"
                      className={`px-4 py-2.5 font-medium ${NUMERIC.has(column) ? 'text-right' : 'text-left'}`}
                    >
                      {t(`hr.columns.${column}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => (
                  <tr key={`${row.employee ?? row.role ?? row.document}-${index}`} className="border-border border-b last:border-0">
                    {COLUMNS[type].map((column, cellIndex) =>
                      cellIndex === 0 ? (
                        <th key={column} scope="row" className="px-4 py-2.5 text-left font-normal">
                          {value(column, row)}
                        </th>
                      ) : (
                        <td key={column} className={`px-4 py-2.5 ${NUMERIC.has(column) ? 'tabular text-right' : ''}`}>
                          {value(column, row)}
                        </td>
                      ),
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}
    </div>
  );
}
