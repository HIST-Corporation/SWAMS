// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { initI18n } from '@swams/i18n';

import { PayrollPage } from './PayrollPage.jsx';

const state = vi.hoisted(() => ({
  session: { principal: null },
  compensation: [],
}));

vi.mock('../../../hooks/useSession.js', () => ({ useSession: () => state.session }));

// Keep the real module's exports; override only the queries PayrollPage and
// its default Processing tab call, so neither reaches the network.
vi.mock('../hooks/usePayroll.js', async (importOriginal) => ({
  ...(await importOriginal()),
  useCompensation: () => ({
    rows: state.compensation,
    isLoading: false,
    error: null,
    refetch: vi.fn(),
  }),
  usePayslips: () => ({ rows: [], isLoading: false, error: null, refetch: vi.fn() }),
  usePayPeriods: () => ({ rows: [], isLoading: false, error: null }),
  usePayRun: () => ({ run: null, history: [], isLoading: false, error: null, refetch: vi.fn() }),
  useCreatePayRun: () => ({ mutate: vi.fn(), isPending: false }),
  useTransitionPayRun: () => ({ mutate: vi.fn(), isPending: false }),
  useResolveException: () => ({ mutate: vi.fn(), isPending: false }),
}));

const i18n = initI18n({ lng: 'en' });

const TEAM_LEAD = { principal: { id: 'u_anita', role: 'team_lead' } };
const OWNER = { principal: { id: 'u_aarav', role: 'owner' } };

const COMPENSATION = [
  {
    id: 'comp_anita',
    employee: { id: 'u_anita', name: 'Anita Thapa' },
    basic: 98000,
    deductions: 0,
    period: '2026-09',
    month: 'September 2026',
  },
];

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <PayrollPage />
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('PayrollPage', () => {
  beforeEach(() => {
    state.session = TEAM_LEAD;
    state.compensation = COMPENSATION;
  });

  it('shows a team lead their own salary, not the HR placeholder', () => {
    renderPage();

    expect(screen.getByRole('heading', { level: 1, name: 'My Salary' })).toBeInTheDocument();
    expect(screen.getByText('Your own pay details — simple and read-only.')).toBeInTheDocument();
    expect(screen.getByText('Salary Overview')).toBeInTheDocument();
    expect(screen.getAllByText('98,000').length).toBeGreaterThan(0);
    expect(screen.queryByText('HR / Admin')).toBeNull();
    expect(screen.queryByText('HR payroll workspace — full payroll management.')).toBeNull();
  });

  it('shows the owner the read-only organization workspace', async () => {
    state.session = OWNER;
    renderPage();

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Payroll & compensation' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Read only')).toBeInTheDocument();
    expect(
      screen.getAllByText('You can read this workspace; only HR processes payroll.').length,
    ).toBeGreaterThan(0);
    expect(screen.queryByRole('heading', { level: 1, name: 'My Salary' })).toBeNull();
  });
});
