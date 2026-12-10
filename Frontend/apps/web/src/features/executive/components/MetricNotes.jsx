import { useTranslation } from 'react-i18next';
import { Card, CardTitle } from '@swams/ui';

/**
 * Metric notes — the governance layer: every figure on the page with its
 * definition, source and period, plus the limits of this build.
 *
 * A reader who cannot check a number cannot trust it. The section is collapsed
 * so it never competes with the figures, but it is always present.
 */
export function MetricNotes({ asOf }) {
  const { t } = useTranslation('executive');
  const period = asOf ?? t('notes.noPeriod');

  const rows = [
    { id: 'headcount', name: t('notes.headcountName'), def: t('notes.headcountDef'), source: t('notes.sourceOrg') },
    { id: 'rate', name: t('notes.rateName'), def: t('notes.rateDef'), source: t('notes.sourceOrg') },
    { id: 'present', name: t('notes.presentName'), def: t('notes.presentDef'), source: t('notes.sourceOrg') },
    { id: 'absent', name: t('notes.absentName'), def: t('notes.absentDef'), source: t('notes.sourceOrg') },
    { id: 'dept', name: t('notes.deptName'), def: t('notes.deptDef'), source: t('notes.sourceOwner') },
  ];

  return (
    <Card className="min-w-0" aria-labelledby="exec-notes">
      <details>
        <summary className="cursor-pointer list-none">
          <CardTitle id="exec-notes" className="mb-0 inline">
            {t('notes.title')}
          </CardTitle>
          <span className="text-text-faint ml-2 text-xs">{t('notes.hint')}</span>
        </summary>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[560px] border-collapse text-sm">
            <thead>
              <tr className="text-text-faint text-xs">
                <th scope="col" className="border-border border-b px-2 py-2 text-left font-semibold">
                  {t('notes.colMetric')}
                </th>
                <th scope="col" className="border-border border-b px-2 py-2 text-left font-semibold">
                  {t('notes.colDefinition')}
                </th>
                <th scope="col" className="border-border border-b px-2 py-2 text-left font-semibold">
                  {t('notes.colSource')}
                </th>
                <th scope="col" className="border-border border-b px-2 py-2 text-left font-semibold">
                  {t('notes.colPeriod')}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-border border-b last:border-0">
                  <th scope="row" className="px-2 py-2.5 text-left font-medium whitespace-nowrap">
                    {row.name}
                  </th>
                  <td className="text-text-muted px-2 py-2.5">{row.def}</td>
                  <td className="text-text-muted px-2 py-2.5">{row.source}</td>
                  <td className="tabular text-text-muted px-2 py-2.5 whitespace-nowrap">{period}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="mt-4 grid gap-3 text-xs">
          <p className="text-text-muted">
            <span className="text-text font-semibold">{t('notes.limitsTitle')}</span>{' '}
            {t('notes.limits')}
          </p>
          <p className="text-text-muted">
            <span className="text-text font-semibold">{t('notes.bsTitle')}</span>{' '}
            {t('notes.bsBody')}
          </p>
        </div>
      </details>
    </Card>
  );
}
