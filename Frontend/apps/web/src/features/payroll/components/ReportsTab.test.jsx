// @vitest-environment jsdom
import { describe, expect, it, beforeEach, vi } from 'vitest';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { formatDateAd, initI18n } from '@swams/i18n';
import { ReportsTab } from './ReportsTab.jsx';

// The tab only needs the report payload; the hook is the seam we stub.
vi.mock('../hooks/usePayroll.js', () => ({
  usePayrollReport: (type) => ({
    isLoading: false,
    error: null,
    report:
      type === 'reimbursements'
        ? {
            columns: ['employee', 'category', 'amount', 'status'],
            rows: [{ employee: 'Priya Sharma', category: 'medical', amount: 3000, status: 'pending' }],
            csv: '',
          }
        : {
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

function renderTab() {
  return render(
    <I18nextProvider i18n={i18n}>
      <ReportsTab />
    </I18nextProvider>,
  );
}

/** The report picker is the tab's only combobox. */
async function pickType(user, type) {
  await user.selectOptions(screen.getByRole('combobox'), type);
}

describe('ReportsTab cell formatting', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en');
  });

  it('formats a loans row in English', async () => {
    const user = userEvent.setup();
    renderTab();
    await pickType(user, 'loans');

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

  it('formats a loans row in Nepali', async () => {
    const user = userEvent.setup();
    renderTab();
    await screen.findByText('Prakash Gurung');

    await act(async () => {
      await i18n.changeLanguage('ne');
    });
    await pickType(user, 'loans');

    const row = (await screen.findByText('सक्रिय')).closest('tr');
    expect(within(row).getByText('रू 2,00,000')).toBeTruthy();
    expect(within(row).getByText('रू 1,60,000')).toBeTruthy();
    // Same formatter the audit tab uses, so the ICU data set decides the script.
    expect(within(row).getByText(formatDateAd(NEXT_DUE, { locale: 'ne-NP' }))).toBeTruthy();
    expect(within(row).queryByText('2026-11-07')).toBeNull();
    expect(within(row).queryByText('active')).toBeNull();
  });

  it('formats a reimbursements row in English', async () => {
    const user = userEvent.setup();
    renderTab();
    await pickType(user, 'reimbursements');

    const row = (await screen.findByText('Priya Sharma')).closest('tr');
    expect(within(row).getByText('NPR 3,000')).toBeTruthy();
    expect(within(row).getByText('Medical')).toBeTruthy();
    expect(within(row).getByText('Pending')).toBeTruthy();

    expect(within(row).queryByText('3000')).toBeNull();
    expect(within(row).queryByText('medical')).toBeNull();
    expect(within(row).queryByText('pending')).toBeNull();
  });

  it('formats a reimbursements row in Nepali', async () => {
    const user = userEvent.setup();
    renderTab();
    // Wait for the first report so the switch to Nepali happens on a settled tab.
    await screen.findByText('Prakash Gurung');

    await act(async () => {
      await i18n.changeLanguage('ne');
    });
    await pickType(user, 'reimbursements');

    const row = (await screen.findByText('चिकित्सा')).closest('tr');
    expect(within(row).getByText('रू 3,000')).toBeTruthy();
    expect(within(row).getByText('बाँकी')).toBeTruthy();

    expect(within(row).queryByText('3000')).toBeNull();
    expect(within(row).queryByText('medical')).toBeNull();
    expect(within(row).queryByText('pending')).toBeNull();
  });
});
