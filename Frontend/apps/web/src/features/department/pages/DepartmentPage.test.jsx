// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { initI18n } from '@swams/i18n';
import { DepartmentPage } from './DepartmentPage.jsx';
import { fetchDepartment, fetchDepartmentMembers, updateDepartment } from '../api.js';

const state = vi.hoisted(() => ({
  session: { principal: { id: 'u_ramesh', role: 'manager' } },
  allowManage: true,
}));

vi.mock('@swams/permissions', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    can: (principal, permission) => state.allowManage && actual.can(principal, permission),
  };
});

vi.mock('../api.js', () => ({
  fetchDepartment: vi.fn(),
  fetchDepartmentMembers: vi.fn(),
  updateDepartment: vi.fn(),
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

const DEPARTMENT = {
  id: 'dep_eng',
  name: 'Engineering',
  description: 'Product engineering.',
  manager: { id: 'u_ramesh', name: 'Ramesh Adhikari', initials: 'RA' },
  headcount: 11,
  teams: [{ id: 'team_1', name: 'Backend', lead: null, members: 2 }],
};

const MEMBERS = [
  { id: 'u_ramesh', name: 'Ramesh Adhikari', presence: 'in', tasks: 0, roleKey: 'manager' },
  { id: 'u_priya', name: 'Priya Sharma', presence: 'out', tasks: 2, roleKey: 'engineer' },
];

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <DepartmentPage />
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('DepartmentPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.session = { principal: { id: 'u_ramesh', role: 'manager' } };
    state.allowManage = true;
    fetchDepartment.mockResolvedValue(DEPARTMENT);
    fetchDepartmentMembers.mockResolvedValue({ departmentId: 'dep_eng', rows: MEMBERS });
    updateDepartment.mockResolvedValue({ ...DEPARTMENT, description: 'Updated.' });
  });

  it('reads the department the server scoped for this session', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Engineering' })).toBeInTheDocument();
    expect(fetchDepartment).toHaveBeenCalledWith('dep_eng');
    // The header and the edit form's textarea both carry it.
    expect(screen.getAllByText('Product engineering.').length).toBeGreaterThan(0);
    expect(screen.getByText('11')).toBeInTheDocument();
    // The manager stat and the form's selected option both name them.
    expect(screen.getAllByText('Ramesh Adhikari').length).toBeGreaterThan(0);
  });

  it('saves an edit through the server and shows the saved record', async () => {
    const user = userEvent.setup();
    renderPage();

    await screen.findByRole('heading', { name: 'Engineering' });
    const about = screen.getByLabelText(/about/i);
    await user.clear(about);
    await user.type(about, 'Updated.');
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() =>
      expect(updateDepartment).toHaveBeenCalledWith('dep_eng', {
        name: 'Engineering',
        description: 'Updated.',
        managerId: 'u_ramesh',
      }),
    );
    expect(await screen.findByText('Department updated.')).toBeInTheDocument();
  });

  it('does not offer the edit form to a session without team.manage', async () => {
    state.allowManage = false;
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Engineering' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save changes' })).toBeNull();
  });

  it('says what to do when the session has no department', async () => {
    state.session = { principal: { id: 'u_priya', role: 'staff' } };
    renderPage();

    expect(await screen.findByText('No department assigned')).toBeInTheDocument();
    expect(fetchDepartment).not.toHaveBeenCalled();
  });
});
