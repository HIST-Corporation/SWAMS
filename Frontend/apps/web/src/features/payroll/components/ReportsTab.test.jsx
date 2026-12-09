// @vitest-environment jsdom
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { formatDateAd, initI18n } from '@swams/i18n';
import { ReportsTab } from './ReportsTab.jsx';

// The tab only needs the report payload; the hook is the seam we stub.
vi.mock('../hooks/usePayroll.js', () => ({
  usePayrollReport: () => ({
    isLoading: false,
    error: null,
    report: {
      columns: ['employee', 'principal', 'outstanding', 'nextDue', 'status'],
      rows: [
        {
          employee: 'Prakash Gurung',
          principal: 200000,
          outstanding: 160000,
          nextDue: '2026-11-07',
          status: 'active',
        },
      ],
      csv: '',
    },
  }),
}));

const i18n = initI18n();
const NEXT_DUE = new Date('2026-11-07T12:00:00Z');

describe('ReportsTab cell formatting', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('formats a loans row in English', async () => {
    render(
      <I18nextProvider i18n={i18n}>
        <ReportsTab />
      </I18nextProvider>,
    );

    const row = (await screen.findByText('Prakash Gurung')).closest('tr');
    expect(within(row).getByText('NPR 2,00,000')).toBeTruthy();
    expect(within(row).getByText('NPR 1,60,000')).toBeTruthy();
    expect(within(row).getByText('7 Nov 2026')).toBeTruthy();
    expect(within(row).getByText('Active')).toBeTruthy();

    // Raw API values must never reach the table.
    expect(within(row).queryByText('200000')).toBeNull();
    expect(within(row).queryByText('2026-11-07')).toBeNull();
    expect(within(row).queryByText('active')).toBeNull();
  });

  it('formats the same row in Nepali', async () => {
    render(
      <I18nextProvider i18n={i18n}>
        <ReportsTab />
      </I18nextProvider>,
    );
    await screen.findByText('Prakash Gurung');

    await act(async () => {
      await i18n.changeLanguage('ne');
    });

    const row = (await screen.findByText('सक्रिय')).closest('tr');
    expect(within(row).getByText('रू 2,00,000')).toBeTruthy();
    expect(within(row).getByText('रू 1,60,000')).toBeTruthy();
    // Same formatter the audit tab uses, so the ICU data set decides the script.
    expect(within(row).getByText(formatDateAd(NEXT_DUE, { locale: 'ne-NP' }))).toBeTruthy();
    expect(within(row).queryByText('2026-11-07')).toBeNull();
    expect(within(row).queryByText('active')).toBeNull();
  });
});
