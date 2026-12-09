import { useTranslation } from 'react-i18next';
import { formatMonthYear } from '@swams/i18n';

/**
 * Pay-period names in the active language. The API stores an English label
 * ("October 2026"), so the month is printed from the period's own start date.
 * Every payroll screen must use this, or Nepali pages mix in English months.
 *
 * @returns {(period: { start?: string, label?: string } | undefined, fallback?: string) => string}
 */
export function usePeriodLabel() {
  const { i18n } = useTranslation('payroll');
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  return (period, fallback = '') =>
    period?.start ? formatMonthYear(new Date(period.start), { locale }) : (period?.label ?? fallback);
}
