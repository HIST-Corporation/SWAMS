import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CircleCheck, TriangleAlert } from 'lucide-react';
import { Card, CardTitle } from '@swams/ui';
import { formatPercent } from '@swams/i18n';

/**
 * Department scorecard — every department's reported attendance rate beside its
 * headcount, compared with the organization target.
 *
 * The rows keep the server's order and values. Headcount comes from the
 * organization summary; a department missing there prints "Not reported"
 * instead of an invented zero. Status is a word plus an icon, never colour
 * alone.
 */
export function DepartmentScorecard({ departments = [], headcounts = {}, target = null }) {
  const { t } = useTranslation('executive');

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
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[440px] border-collapse text-sm">
            <caption className="sr-only">{t('departments.caption')}</caption>
            <thead>
              <tr className="text-text-faint text-xs">
                <th scope="col" className="border-border border-b px-2 py-2 text-left font-semibold">
                  {t('departments.colDepartment')}
                </th>
                <th
                  scope="col"
                  className="border-border border-b px-2 py-2 text-right font-semibold"
                >
                  {t('departments.colHeadcount')}
                </th>
                <th
                  scope="col"
                  className="border-border border-b px-2 py-2 text-right font-semibold"
                >
                  {t('departments.colRate')}
                </th>
                <th
                  scope="col"
                  className="border-border border-b px-2 py-2 text-right font-semibold"
                >
                  {t('departments.colStatus')}
                </th>
              </tr>
            </thead>
            <tbody>
              {departments.map((dept) => {
                const onTarget = target === null ? null : Number(dept.rate) >= target;
                return (
                  <tr key={dept.id} className="border-border border-b last:border-0">
                    <th
                      scope="row"
                      className="px-2 py-2.5 text-left font-medium whitespace-nowrap"
                    >
                      {dept.name}
                    </th>
                    <td className="tabular px-2 py-2.5 text-right">
                      {headcounts[dept.id] ?? t('departments.notReported')}
                    </td>
                    <td className="tabular px-2 py-2.5 text-right">{formatPercent(dept.rate)}</td>
                    <td className="px-2 py-2.5 text-right">
                      {onTarget === null ? (
                        <span className="text-text-faint">
                          {t('departments.noTarget')}
                        </span>
                      ) : (
                        <span
                          className={`inline-flex items-center gap-1 text-xs font-medium whitespace-nowrap ${
                            onTarget ? 'text-success-text' : 'text-warning-text'
                          }`}
                        >
                          {onTarget ? (
                            <CircleCheck aria-hidden="true" size={13} strokeWidth={2} />
                          ) : (
                            <TriangleAlert aria-hidden="true" size={13} strokeWidth={2} />
                          )}
                          {t(onTarget ? 'departments.above' : 'departments.below')}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
