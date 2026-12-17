import { useState } from 'react';
import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, Skeleton } from '@swams/ui';
import { formatDateAd, formatMoney } from '@swams/i18n';
import { triggerBlobDownload } from '../../../lib/download.js';
import { usePayrollReport } from '../hooks/usePayroll.js';

const TYPES = ['register', 'deductions', 'overtime', 'loans', 'reimbursements'];

/** Columns that hold rupees; the API sends them as bare numbers. */
const MONEY_COLUMNS = new Set([
  'gross',
  'deductions',
  'net',
  'overtimePay',
  'principal',
  'outstanding',
  'amount',
]);

/** `status` and `category` arrive as raw keys such as `pending` or `medical`. */
const LABEL_COLUMNS = new Set(['status', 'category']);

/** ISO day strings — noon UTC keeps the printed day the same in every zone. */
const DATE_COLUMNS = new Set(['nextDue']);

function cellText(value, column, { locale, dateLocale, t }) {
  if (value === null || value === undefined || value === '') return '—';
  if (MONEY_COLUMNS.has(column)) return formatMoney(Number(value), { locale });
  if (DATE_COLUMNS.has(column)) {
    const date = new Date(`${value}T12:00:00Z`);
    return Number.isNaN(date.getTime()) ? String(value) : formatDateAd(date, { locale: dateLocale });
  }
  if (LABEL_COLUMNS.has(column)) {
    // Unknown values stay readable as the API sent them.
    return t(`reports.${column}.${value}`, { defaultValue: String(value) });
  }
  return String(value);
}

/** One report at a time; the CSV is the API's own export of the rows shown. */
export function ReportsTab() {
  const { t, i18n } = useTranslation('payroll');
  const [type, setType] = useState('register');
  const locale = i18n.language === 'ne' ? 'ne' : 'en';
  const dateLocale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';
  const report = usePayrollReport(type);
  const [status, setStatus] = useState(null);

  const download = () => {
    if (!report.report?.csv) return;
    const date = new Date().toISOString().slice(0, 10);
    triggerBlobDownload(
      new Blob([report.report.csv], { type: 'text/csv;charset=utf-8' }),
      `swams-payroll-${type}-${date}.csv`,
    );
    setStatus(t('reports.downloaded'));
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <label className="grid gap-1">
          <span className="text-text-muted text-xs font-medium">{t('reports.type')}</span>
          <select
            className="border-border bg-surface text-text rounded-input h-10 border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow"
            value={type}
            onChange={(event) => {
              setType(event.target.value);
              setStatus(null);
            }}
          >
            {TYPES.map((key) => (
              <option key={key} value={key}>
                {t(`reports.types.${key}`)}
              </option>
            ))}
          </select>
        </label>
        <Button
          size="sm"
          variant="secondary"
          onClick={download}
          disabled={!report.report?.rows?.length}
        >
          <Download aria-hidden="true" size={15} />
          {t('reports.download')}
        </Button>
      </div>

      <p className="text-text-faint text-xs">{t('reports.sampleNote')}</p>
      {status ? (
        <p role="status" className="text-success-text text-sm">
          {status}
        </p>
      ) : null}

      {report.isLoading ? <Skeleton block className="h-48 rounded-card" /> : null}
      {report.error ? (
        <ErrorState message={report.error.message} requestId={report.error.requestId} />
      ) : null}

      {report.report ? (
        report.report.rows.length === 0 ? (
          <p className="text-text-muted text-sm">{t('reports.empty')}</p>
        ) : (
          <div className="border-border relative min-w-0 overflow-x-auto rounded-card border">
            <table className="w-full min-w-[38rem] border-collapse text-sm">
              <caption className="sr-only">{t(`reports.types.${type}`)}</caption>
              <thead>
                <tr className="bg-surface-sunken border-border border-b">
                  {report.report.columns.map((column) => (
                    <th key={column} scope="col" className="text-text-muted px-4 py-2.5 text-left font-medium">
                      {t(`reports.cols.${column}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {report.report.rows.map((row, index) => (
                  <tr key={index} className="border-border border-b last:border-0">
                    {report.report.columns.map((column) => (
                      <td
                        key={column}
                        className={
                          MONEY_COLUMNS.has(column)
                            ? 'tabular px-4 py-2.5 whitespace-nowrap'
                            : DATE_COLUMNS.has(column)
                              ? 'px-4 py-2.5 whitespace-nowrap'
                              : 'px-4 py-2.5'
                        }
                      >
                        {cellText(row[column], column, { locale, dateLocale, t })}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}
    </div>
  );
}
