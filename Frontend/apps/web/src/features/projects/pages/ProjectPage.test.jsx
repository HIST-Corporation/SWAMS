// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { initI18n } from '@swams/i18n';

import { ProjectPage } from './ProjectPage.jsx';
import { fetchProject, setMilestoneStatus } from '../api.js';

const state = vi.hoisted(() => ({
  session: { principal: { id: 'u_ramesh', role: 'manager' } },
}));

vi.mock('../api.js', () => ({
  fetchProject: vi.fn(),
  setMilestoneStatus: vi.fn(),
}));
vi.mock('../../../hooks/useSession.js', () => ({ useSession: () => state.session }));

const i18n = initI18n({ lng: 'en' });

const DETAIL = {
  id: 'proj_atlas',
  name: 'Atlas payroll rollout',
  description: 'Move payroll onto the Atlas service.',
  status: 'active',
  department: { id: 'dep_eng', name: 'Engineering' },
  lead: { id: 'u_ramesh', name: 'Ramesh Adhikari', initials: 'RA' },
  startDate: '2026-10-01',
  dueDate: '2027-01-15',
  milestones: [
    { id: 'ms_1', title: 'Schema agreed', due: '2026-10-20', status: 'done', doneAt: '2026-10-19T00:00:00.000Z' },
    { id: 'ms_2', title: 'Cut over payroll', due: '2027-01-10', status: 'open', doneAt: null },
  ],
  risks: [
    { id: 'risk_1', title: 'Filing format changes', severity: 'high', status: 'open', mitigation: '' },
  ],
};

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter initialEntries={['/work/projects/proj_atlas']}>
          <Routes>
            <Route path="/work/projects/:id" element={<ProjectPage />} />
          </Routes>
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('ProjectPage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    state.session = { principal: { id: 'u_ramesh', role: 'manager' } };
    fetchProject.mockResolvedValue(DETAIL);
  });

  it('shows the record, its milestones and its risks', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { name: 'Atlas payroll rollout' })).toBeInTheDocument();
    expect(screen.getByText('Schema agreed')).toBeInTheDocument();
    expect(screen.getByText('Cut over payroll')).toBeInTheDocument();
    expect(screen.getByText('Filing format changes')).toBeInTheDocument();
    expect(screen.getByText('High')).toBeInTheDocument();
  });

  it('resolves a milestone through the server', async () => {
    const user = userEvent.setup();
    setMilestoneStatus.mockResolvedValue({
      ...DETAIL,
      milestones: DETAIL.milestones.map((item) =>
        item.id === 'ms_2' ? { ...item, status: 'done' } : item,
      ),
    });
    renderPage();

    await screen.findByText('Cut over payroll');
    await user.click(screen.getByRole('button', { name: 'Mark done' }));

    expect(setMilestoneStatus).toHaveBeenCalledWith({
      projectId: 'proj_atlas',
      milestoneId: 'ms_2',
      status: 'done',
    });
    expect(await screen.findByRole('button', { name: 'Reopen' })).toBeInTheDocument();
  });

  it('tells an owner the overview is read-only and links back to the company view', async () => {
    state.session = { principal: { id: 'u_aarav', role: 'owner' } };
    renderPage();

    await screen.findByRole('heading', { name: 'Atlas payroll rollout' });
    expect(screen.getByText(/Read-only\./)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to the company view' })).toHaveAttribute(
      'href',
      '/executive',
    );
    expect(screen.queryByRole('button', { name: 'Mark done' })).toBeNull();
  });
});
