import { Link } from 'react-router-dom';
import { ChevronRight, Users } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Avatar, Badge, EmptyState, ErrorState, Skeleton } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';

const TONE = {
  active: 'success',
  on_leave: 'info',
  notice: 'warning',
  former: 'neutral',
  archived: 'neutral',
};

/** Read-only directory rows. Every name opens that employee's profile. */
export function EmployeeTable({ rows, isLoading, error, onRetry }) {
  const { t, i18n } = useTranslation('people');
  const { t: tn } = useTranslation('nav');
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  if (isLoading) {
    return (
      <div className="grid gap-2" aria-busy="true">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-14 rounded-card" />
        ))}
      </div>
    );
  }
  if (error) {
    return <ErrorState message={error.message} requestId={error.requestId} onRetry={onRetry} />;
  }
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Users aria-hidden="true" size={20} strokeWidth={1.75} />}
        title={t('directory.emptyTitle')}
        body={t('directory.emptyBody')}
      />
    );
  }

  return (
    <div className="border-border min-w-0 overflow-x-auto rounded-card border [contain:paint]">
      <table className="w-full min-w-[52rem] border-collapse text-sm">
        <caption className="sr-only">{t('directory.tableCaption')}</caption>
        <thead>
          <tr className="bg-surface-sunken border-border border-b">
            {['employee', 'dept', 'designation', 'type', 'joined', 'status'].map((key) => (
              <th key={key} scope="col" className="text-text-muted px-4 py-2.5 text-left font-medium">
                {t(`directory.col.${key}`)}
              </th>
            ))}
            <th scope="col" className="px-4 py-2.5">
              <span className="sr-only">{t('directory.col.open')}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} className="border-border hover:bg-surface-sunken border-b last:border-0">
              <th scope="row" className="px-4 py-3 text-left font-normal">
                <Link
                  to={`/people/${row.id}`}
                  className="focus-visible:ring-primary flex items-center gap-3 rounded-input focus-visible:outline-none focus-visible:ring-2"
                >
                  <Avatar name={row.name} size="sm" />
                  <span className="min-w-0">
                    <span className="text-text block truncate text-sm font-medium">{row.name}</span>
                    <span className="text-text-faint tabular block text-xs">{row.employeeId}</span>
                  </span>
                </Link>
              </th>
              <td className="px-4 py-3">
                <span className="block">{t(`departments.${row.dept}`, { defaultValue: row.dept })}</span>
                <span className="text-text-faint block text-xs">{row.team}</span>
              </td>
              <td className="px-4 py-3">{tn(`job.${row.designationKey}`)}</td>
              <td className="px-4 py-3">{t(`employmentType.${row.employmentType}`)}</td>
              <td className="tabular px-4 py-3">
                {formatDateAd(new Date(row.joinDate), { locale })}
              </td>
              <td className="px-4 py-3">
                <Badge tone={TONE[row.status] ?? 'neutral'}>{t(`status.${row.status}`)}</Badge>
              </td>
              <td className="px-4 py-3 text-right">
                <Link
                  to={`/people/${row.id}`}
                  aria-label={t('directory.openProfile', { name: row.name })}
                  className="text-text-faint hover:text-text inline-flex rounded-input p-1"
                >
                  <ChevronRight aria-hidden="true" size={16} />
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
