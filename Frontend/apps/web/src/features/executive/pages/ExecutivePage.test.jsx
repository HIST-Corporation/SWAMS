// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { initI18n } from '@swams/i18n';

const state = vi.hoisted(() => ({
  session: { user: { id: 'u_owner', name: 'Aarav Khadka' }, org: { name: 'Himal Digital' } },
  org: null,
  owner: null,
  projects: null,
}));

vi.mock('../../../hooks/useSession.js', () => ({ useSession: () => state.session }));
vi.mock('../../dashboard/index.js', () => ({
  useOrgDashboard: () => state.org,
  useOwnerDashboard: () => state.owner,
  OrgTrendChart: () => <div data-testid="trend" />,
  BenchmarkTable: () => <div data-testid="benchmark" />,
  TodayMeetings: () => <div data-testid="meetings" />,
  buildOrgSnapshotCsv: () => '',
}));
vi.mock('../../projects/index.js', () => ({ useProjects: () => state.projects }));

import { ExecutivePage } from './ExecutivePage.jsx';

const i18n = initI18n({ lng: 'en' });

const BOARD = {
  asOf: '2026-12-10',
  kpi: {
    present: 127,
    rate: 89.4,
    headcount: 142,
    headcountDelta: 4,
    onLeave: 8,
    pendingLeave: 2,
    absent: 7,
    unexcused: 3,
  },
  presence: { present: 124, late: 3, onLeave: 8, notIn: 7, expected: 142 },
  trend: { target: 85, points: [] },
  departments: [
    { id: 'dept_eng', name: 'Engineering', rate: 96 },
    { id: 'dept_finance', name: 'Finance', rate: 79 },
  ],
};

const SUMMARY = {
  departments: [
    { id: 'dept_eng', name: 'Engineering', headcount: 52 },
    { id: 'dept_finance', name: 'Finance', headcount: 23 },
  ],
  approvals: { pendingLeave: 2, pendingCorrections: 3 },
};

const PROJECTS = {
  rows: [
    {
      id: 'proj_atlas',
      name: 'Atlas payroll rollout',
      status: 'active',
      department: { id: 'dep_eng', name: 'Engineering' },
      lead: { id: 'u_ramesh', name: 'Ramesh Adhikari' },
      dueDate: '2027-01-15',
      milestones: { total: 3, done: 2 },
      risks: { open: 2, high: 1 },
    },
    {
      id: 'proj_portal',
      name: 'Client portal redesign',
      status: 'at_risk',
      department: { id: 'dep_eng', name: 'Engineering' },
      lead: null,
      dueDate: null,
      milestones: { total: 2, done: 1 },
      risks: { open: 1, high: 1 },
    },
  ],
  isLoading: false,
  error: null,
  refetch: () => {},
};

const idle = { isLoading: false, error: null, refetch: () => {}, board: null };

function renderPage() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <ExecutivePage />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeEach(() => {
  state.org = { ...idle, board: BOARD };
  state.owner = { ...idle, board: SUMMARY };
  state.projects = PROJECTS;
});

afterEach(cleanup);

describe('ExecutivePage', () => {
  it('prints the company figures from the organization board', () => {
    renderPage();

    expect(screen.getAllByText(i18n.t('executive:kpi.headcount')).length).toBeGreaterThan(0);
    expect(screen.getAllByText('142').length).toBeGreaterThan(0);
    expect(screen.getByText('89.4%')).toBeTruthy();
    expect(screen.getByText(i18n.t('executive:kpi.unexcused', { count: 3 }))).toBeTruthy();
    expect(screen.getByTestId('trend')).toBeTruthy();
  });

  it('names every department that is under the target', () => {
    renderPage();

    expect(
      screen.getByText(i18n.t('executive:health.belowTarget', { count: 1, target: '85%' })),
    ).toBeTruthy();
    const row = screen.getByRole('row', { name: /Finance/ });
    expect(row.textContent).toContain('23');
    expect(row.textContent).toContain('79%');
    expect(row.textContent).toContain(i18n.t('executive:departments.below'));
  });

  it('separates its own queues from the roles that own them', () => {
    renderPage();

    expect(screen.getByText(/HR owns this queue/)).toBeTruthy();
    expect(screen.getByText(/Department managers own this queue/)).toBeTruthy();
  });

  it('stays quiet when nothing is out of line', () => {
    state.org = {
      ...idle,
      board: {
        ...BOARD,
        kpi: { ...BOARD.kpi, absent: 0, unexcused: 0, pendingLeave: 0 },
        departments: [{ id: 'dept_eng', name: 'Engineering', rate: 96 }],
      },
    };
    state.owner = { ...idle, board: { ...SUMMARY, approvals: { pendingCorrections: 0 } } };
    renderPage();

    expect(screen.getByText(i18n.t('executive:health.emptyTitle'))).toBeTruthy();
  });

  it('shows the empty state when there are no departments yet', () => {
    state.org = { ...idle, board: { ...BOARD, departments: [] } };
    state.owner = { ...idle, board: { ...SUMMARY, departments: [] } };
    renderPage();

    expect(screen.getByText(i18n.t('executive:departments.emptyTitle'))).toBeTruthy();
  });

  it('lists the project portfolio with its own counts', () => {
    renderPage();

    const atlas = screen.getByText('Atlas payroll rollout', { selector: 'p' }).closest('li');
    expect(within(atlas).getByRole('link')).toHaveAttribute('href', '/work/projects/proj_atlas');
    expect(atlas.textContent).toContain('2/3 milestones');
    expect(atlas.textContent).toContain('2 open · 1 high');
    expect(atlas.textContent).toContain('15 Jan 2027');

    const portal = screen.getByText('Client portal redesign', { selector: 'p' }).closest('li');
    expect(portal.textContent).toContain('At risk');
    expect(portal.textContent).toContain('No lead yet');
    expect(portal.textContent).toContain('No due date');
  });

  it('says when the portfolio is empty', () => {
    state.projects = { ...PROJECTS, rows: [] };
    renderPage();

    expect(screen.getByText(i18n.t('executive:portfolio.emptyTitle'))).toBeTruthy();
  });

  it('reports a failed request instead of empty figures', () => {
    state.org = { ...idle, error: { message: 'Board unavailable', requestId: 'req_1' } };
    renderPage();

    expect(screen.getByText('Board unavailable')).toBeTruthy();
  });
});
