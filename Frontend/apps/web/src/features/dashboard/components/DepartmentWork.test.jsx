// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { initI18n } from '@swams/i18n';

const state = vi.hoisted(() => ({
  session: { principal: { id: 'u_manager', role: 'manager' } },
  mgr: {
    isLoading: false,
    error: null,
    refetch: () => {},
    board: { asOf: '2026-12-07', department: { id: 'd_eng' } },
  },
  org: {
    board: {
      departments: [
        { id: 'd_eng', name: 'Engineering' },
        { id: 'd_ops', name: 'Operations' },
      ],
    },
  },
  tasks: { isLoading: false, error: null, refetch: () => {}, rows: [], lanes: [] },
  team: { isLoading: false, error: null, refetch: () => {}, rows: [] },
}));

vi.mock('../../../hooks/useSession.js', () => ({ useSession: () => state.session }));
vi.mock('../hooks/useDashboard.js', () => ({
  useManagerDashboard: () => state.mgr,
  useOrgDashboard: () => state.org,
}));
vi.mock('../../tasks/hooks/useTasks.js', () => ({ useTaskBoard: () => state.tasks }));
vi.mock('../../team/hooks/useTeam.js', () => ({ useTeamDirectory: () => state.team }));

import { DepartmentWork } from './DepartmentWork.jsx';

const i18n = initI18n({ lng: 'en' });

const LANES = [
  { id: 'todo', name: 'To do' },
  { id: 'in_progress', name: 'In progress' },
  { id: 'blocked', name: 'Blocked' },
  { id: 'done', name: 'Done' },
];

const PEOPLE = [
  { id: 'u_anita', name: 'Anita Thapa', dept: 'engineering', presence: 'in', tasks: 2 },
  { id: 'u_bikash', name: 'Bikash Rai', dept: 'engineering', presence: 'late', tasks: 1 },
  { id: 'u_sita', name: 'Sita Gurung', dept: 'operations', presence: 'in', tasks: 5 },
];

const TASKS = [
  { id: 't1', lane: 'todo', due: '2026-12-01', assignee: { id: 'u_anita' } },
  { id: 't2', lane: 'in_progress', due: null, assignee: { id: 'u_anita' } },
  { id: 't3', lane: 'blocked', due: null, assignee: { id: 'u_bikash' } },
  // Outside the department: must never reach the panel's numbers.
  { id: 't4', lane: 'todo', due: '2026-12-01', assignee: { id: 'u_sita' } },
];

function renderPanel() {
  return render(
    <I18nextProvider i18n={i18n}>
      <MemoryRouter>
        <DepartmentWork />
      </MemoryRouter>
    </I18nextProvider>,
  );
}

beforeEach(() => {
  state.session = { principal: { id: 'u_manager', role: 'manager' } };
  state.tasks = { ...state.tasks, rows: TASKS, lanes: LANES };
  state.team = { ...state.team, rows: PEOPLE };
  state.mgr = { ...state.mgr, isLoading: false, error: null };
  state.tasks = { ...state.tasks, isLoading: false, error: null };
  state.team = { ...state.team, isLoading: false, error: null };
});

describe('DepartmentWork', () => {
  it('counts only the department’s work, lane by lane', () => {
    renderPanel();

    expect(screen.getByText('To do').nextElementSibling).toHaveTextContent('1');
    expect(screen.getByText('In progress').nextElementSibling).toHaveTextContent('1');
    expect(screen.getByText('Blocked').nextElementSibling).toHaveTextContent('1');
    // A closed lane is configuration, not open work.
    expect(screen.queryByText('Done')).toBeNull();
  });

  it('separates overdue from blocked', () => {
    renderPanel();

    expect(screen.getByText(/Overdue/).textContent).toContain('1');
    expect(screen.getByText(/Blocked ·/).textContent).toContain('1');
  });

  it('lists only department people, late work first', () => {
    renderPanel();

    expect(screen.getByText('Anita Thapa')).toBeTruthy();
    expect(screen.getByText('Bikash Rai')).toBeTruthy();
    expect(screen.queryByText('Sita Gurung')).toBeNull();

    const rows = screen.getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain('Anita Thapa');
    expect(rows[1].textContent).toContain('Bikash Rai');
  });

  it('offers only the quick actions this session may open', () => {
    renderPanel();

    expect(screen.getByRole('link', { name: 'Open task board' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Review approvals' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Attendance register' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reports' })).toBeTruthy();
  });

  it('offers the attendance register to a team lead, whose route opens it', () => {
    state.session = { principal: { id: 'u_anita', role: 'team_lead' } };
    renderPanel();

    expect(screen.getByRole('link', { name: 'Attendance register' })).toHaveAttribute(
      'href',
      '/attendance/team',
    );
  });

  it('hides every action a session without those permissions cannot run', () => {
    state.session = { principal: { id: 'u_staff', role: 'staff' } };
    renderPanel();

    expect(screen.queryByRole('link', { name: 'Open task board' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Review approvals' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Attendance register' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Reports' })).toBeNull();
    expect(screen.queryByText(i18n.t('dashboard:mgr.actions.title'))).toBeNull();
  });

  it('says what to do when the department has no people or work', () => {
    state.team = { ...state.team, rows: [] };
    state.tasks = { ...state.tasks, rows: [] };
    renderPanel();

    expect(screen.getByText(i18n.t('dashboard:mgr.people.empty'))).toBeTruthy();
    expect(screen.getByText(i18n.t('dashboard:mgr.work.empty'))).toBeTruthy();
  });
});
