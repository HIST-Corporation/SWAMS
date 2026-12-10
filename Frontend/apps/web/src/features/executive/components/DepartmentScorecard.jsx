import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { Card, CardTitle } from '@swams/ui';
import { formatPercent } from '@swams/i18n';

/**
 * Department scorecard — every department's reported attendance rate beside its
 * headcount, compared with the organization target.
 *
 * Two layouts, one data set: a table from 640px up, and a stacked list below
 * it. A four-column table cannot fit a 360px screen, and shrinking it pushed
 * the status column out of the card, so the phone layout drops the header row
 * instead of clipping it. The rows keep the server's order and values; a
 * department missing from the headcount summary prints "Not reported" rather
 * than an invented zero. Status is a word plus an icon, never colour alone.
 */
export function DepartmentScorecard({ departments = [], headcounts = {}, target = null }) {
  const { t } = useTranslation('executive');
  const headcountOf = (dept) => headcounts[dept.id] ?? t('departments.notReported');
  const targetOf = (dept) => (target === null ? null : Number(dept.rate) >= target);

  return (
    <Card className="min-w-0" aria-labelledby="exec-departments">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <CardTitle id="exec-departments" className="mb-0">
          {t('departments.title')}
        </CardTitle>
        <Link to="/analytics" className="text-primary text-xs font-medium hover:underline">
          {t('departments.openAnalytics')}
        </Link>
      </div>

      {target !== null ? (
        <p className="tabular text-text-faint mt-1 text-xs">
          {t('departments.targetNote', { value: formatPercent(target, { digits: 0 }) })}
        </p>
      ) : null}

      {departments.length === 0 ? (
        <div className="mt-4 text-sm">
          <p className="text-text">{t('departments.emptyTitle')}</p>
          <p className="text-text-faint mt-1">{t('departments.emptyBody')}</p>
        </div>
      ) : (
        <>
          {/* Phones: one block per department, so no header is cut off. */}
          <ul className="mt-3 grid gap-3 sm:hidden">
            {departments.map((dept) => (
              <li key={dept.id} className="border-border border-b pb-3 last:border-0 last:pb-0">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-sm font-medium">{dept.name}</span>
                  <span className="tabular text-text-muted text-xs">
                    {t('departments.peopleCount', { count: headcountOf(dept) })}
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                  <span className="tabular font-semibold">{formatPercent(dept.rate)}</span>
                  <span aria-hidden="true" className="bg-border h-1 w-1 shrink-0 rounded-full" />
                  <Status onTarget={targetOf(dept)} t={t} />
                </div>
              </li>
            ))}
          </ul>

          {/* Tablet and up: the full table with labelled columns. */}
          <div className="mt-3 hidden overflow-x-auto sm:block">
            <table className="w-full border-collapse text-sm">
              <caption className="sr-only">{t('departments.caption')}</caption>
              <thead>
                <tr className="text-text-faint text-xs">
                  <th
                    scope="col"
                    className="border-border border-b px-2 py-2 text-left align-bottom font-semibold"
                  >
                    {t('departments.colDepartment')}
                  </th>
                  <th
                    scope="col"
                    className="border-border border-b px-2 py-2 text-right align-bottom font-semibold"
                  >
                    {t('departments.colHeadcount')}
                  </th>
                  <th
                    scope="col"
                    className="border-border border-b px-2 py-2 text-right align-bottom font-semibold"
                  >
                    {t('departments.colRate')}
                  </th>
                  <th
                    scope="col"
                    className="border-border border-b px-2 py-2 text-right align-bottom font-semibold"
                  >
                    {t('departments.colStatus')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {departments.map((dept) => (
                  <tr key={dept.id} className="border-border border-b last:border-0">
                    <th
                      scope="row"
                      className="px-2 py-2.5 text-left font-medium whitespace-nowrap"
                    >
                      {dept.name}
                    </th>
                    <td className="tabular px-2 py-2.5 text-right">{headcountOf(dept)}</td>
                    <td className="tabular px-2 py-2.5 text-right">{formatPercent(dept.rate)}</td>
                    <td className="px-2 py-2.5 text-right">
                      <Status onTarget={targetOf(dept)} t={t} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}

/** Word + icon; `null` means the organization has no target to compare with. */
function Status({ onTarget, t }) {
  if (onTarget === null) {
    return <span className="text-text-faint">{t('departments.noTarget')}</span>;
  }

  const Icon = onTarget ? CircleCheck : TriangleAlert;

  return (
    <span
      className={`inline-flex items-start gap-1 text-xs font-medium ${
        onTarget ? 'text-success-text' : 'text-warning-text'
      }`}
    >
      <Icon aria-hidden="true" size={13} strokeWidth={2} className="mt-0.5 shrink-0" />
      {t(onTarget ? 'departments.above' : 'departments.below')}
    </span>
  );
}
