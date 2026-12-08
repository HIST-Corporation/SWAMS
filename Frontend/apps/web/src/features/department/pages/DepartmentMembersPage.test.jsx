// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { initI18n } from '@swams/i18n';


import { DepartmentMembersPage } from './DepartmentMembersPage.jsx';
import { fetchDepartmentMembers } from '../api.js';

const state = vi.hoisted(() => ({
  session: { principal: { id: 'u_ramesh', role: 'manager' } },
  allowManage: true,
}));

vi.mock('../api.js', () => ({
  fetchDepartmentMembers: vi.fn(),
}));
vi.mock('../../../hooks/useSession.js', () => ({ useSession: () => state.session }));
vi.mock('../../dashboard/hooks/useDashboard.js', () => ({
  useManagerDashboard: () => ({
    isLoading: false,
    error: null,
    board: { department: { id: 'dep_eng' } },
  }),
  useOrgDashboard: () => ({ isLoading: false, error: null, board: { departments: [] } }),
}));

const i18n = initI18n({ lng: 'en' });




const ROWS = [
  { id: 'u_ramesh', name: 'Ramesh Adhikari', roleKey: 'manager', presence: 'in', status: 'online', tasks: 0, dept: 'engineering', site: 'Kathmandu HQ' },
  { id: 'u_priya', name: 'Priya Sharma', roleKey: 'engineer', presence: 'late', status: 'offline', tasks: 2, dept: 'engineering', site: 'Kathmandu HQ' },
  { id: 'u_sita', name: 'Sita Gurung', roleKey: 'analyst', presence: 'out', status: 'offline', tasks: 0, dept: 'operations', site: 'Pokhara' },
];

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <DepartmentMembersPage />
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('DepartmentMembersPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchDepartmentMembers.mockResolvedValue({ departmentId: 'dep_eng', rows: ROWS });
  });

  it('lists the department roster with presence and open work', async () => {
    renderPage();

    expect(await screen.findByText('Ramesh Adhikari')).toBeInTheDocument();
    expect(screen.getByText('Priya Sharma')).toBeInTheDocument();
    expect(await screen.findByText('3 people — showing 3')).toBeInTheDocument();
  });

  it('reads the count in the singular for a one-person roster', async () => {
    fetchDepartmentMembers.mockResolvedValue({ departmentId: 'dep_eng', rows: [ROWS[0]] });
    renderPage();

    expect(await screen.findByText('1 person — showing 1')).toBeInTheDocument();
  });

  it('filters the roster as the search box changes', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('Ramesh Adhikari');
    await user.type(screen.getByPlaceholderText('Type a name'), 'priya');

    expect(await screen.findByText('3 people — showing 1')).toBeInTheDocument();
    expect(screen.queryByText('Ramesh Adhikari')).toBeNull();
  });

  it('clears a search that matched nothing', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByText('Ramesh Adhikari');
    await user.type(screen.getByPlaceholderText('Type a name'), 'zzz');

    expect(screen.getByText('No one matches')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Show all' }));
    expect(await screen.findByText('3 people — showing 3')).toBeInTheDocument();
  });
});
