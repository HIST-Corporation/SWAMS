// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { initI18n } from '@swams/i18n';

import { ProjectsPage } from './ProjectsPage.jsx';
import { createProject, fetchProjects } from '../api.js';

const state = vi.hoisted(() => ({
  session: { principal: { id: 'u_ramesh', role: 'manager' } },
}));

vi.mock('../api.js', () => ({
  fetchProjects: vi.fn(),
  createProject: vi.fn(),
}));
vi.mock('../../../hooks/useSession.js', () => ({ useSession: () => state.session }));

const i18n = initI18n({ lng: 'en' });

const ROWS = [
  {
    id: 'proj_atlas',
    name: 'Atlas payroll rollout',
    description: 'Move payroll onto the Atlas service.',
    status: 'active',
    department: { id: 'dep_eng', name: 'Engineering' },
    lead: { id: 'u_ramesh', name: 'Ramesh Adhikari', initials: 'RA' },
    startDate: '2026-10-01',
    dueDate: '2027-01-15',
    milestones: { total: 3, done: 2 },
    risks: { open: 2, high: 1 },
  },
];

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <ProjectsPage />
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('ProjectsPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.session = { principal: { id: 'u_ramesh', role: 'manager' } };
    fetchProjects.mockResolvedValue(ROWS);
  });

  it('lists the portfolio with milestone progress, risks and a link to the overview', async () => {
    renderPage();

    const link = await screen.findByRole('link', { name: /Atlas payroll rollout/ });
    expect(link).toHaveAttribute('href', '/work/projects/proj_atlas');
    expect(screen.getByText('Engineering')).toBeInTheDocument();
    expect(screen.getByText('2/3 milestones')).toBeInTheDocument();
    expect(screen.getByText('2 open · 1 high')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
  });

  it('creates a project and shows the server’s confirmation', async () => {
    const user = userEvent.setup();
    createProject.mockResolvedValue({ ...ROWS[0], id: 'proj_new', name: 'New launch' });
    renderPage();

    await screen.findByRole('link', { name: /Atlas payroll rollout/ });
    await user.type(screen.getByLabelText('Name'), 'New launch');
    await user.click(screen.getByRole('button', { name: 'Create project' }));

    expect(createProject.mock.calls[0][0]).toEqual({ name: 'New launch', dueDate: null });
    expect(await screen.findByRole('status')).toHaveTextContent('Project created.');
  });

  it('hides the create form from a session without projects.manage', async () => {
    state.session = { principal: { id: 'u_priya', role: 'staff' } };
    renderPage();

    await screen.findByRole('link', { name: /Atlas payroll rollout/ });
    expect(screen.queryByRole('button', { name: 'Create project' })).toBeNull();
    expect(screen.getByText(/Read-only\./)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Back to the company view' })).toBeNull();
  });

  it('links an owner back to the company view', async () => {
    state.session = { principal: { id: 'u_aarav', role: 'owner' } };
    renderPage();

    await screen.findByRole('link', { name: /Atlas payroll rollout/ });
    expect(screen.getByText(/Read-only\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the company view' })).toHaveAttribute(
      'href',
      '/executive',
    );
  });
});
