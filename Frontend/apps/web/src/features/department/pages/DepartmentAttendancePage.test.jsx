// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { I18nextProvider } from 'react-i18next';
import { MemoryRouter } from 'react-router-dom';
import { initI18n } from '@swams/i18n';

import { DepartmentAttendancePage } from './DepartmentAttendancePage.jsx';
import {
  fetchDepartmentAttendance,
  fetchDepartmentCoverage,
  fetchDepartmentSchedule,
} from '../api.js';

const state = vi.hoisted(() => ({
  session: { principal: { id: 'u_ramesh', role: 'manager', departmentId: 'dep_eng' } },
}));

vi.mock('../api.js', () => ({
  fetchDepartmentAttendance: vi.fn(),
  fetchDepartmentCoverage: vi.fn(),
  fetchDepartmentSchedule: vi.fn(),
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

const REGISTER = {
  departmentId: 'dep_eng',
  date: '2026-12-08',
  shift: { name: 'Day shift', startTime: '09:30', endTime: '18:00', workdayMinutes: 510 },
  summary: { headcount: 3, in: 1, late: 1, leave: 1, absent: 0 },
  rows: [
    {
      id: 'u_ramesh',
      name: 'Ramesh Adhikari',
      site: 'Kathmandu HQ',
      status: 'in',
      clockIn: '09:34',
      clockOut: null,
      workedMinutes: null,
    },
    {
      id: 'u_priya',
      name: 'Priya Sharma',
      site: 'Kathmandu HQ',
      status: 'late',
      clockIn: '10:12',
      clockOut: null,
      workedMinutes: null,
    },
    {
      id: 'u_bikash',
      name: 'Bikash Thapa',
      site: 'Pokhara',
      status: 'leave',
      clockIn: null,
      clockOut: null,
      workedMinutes: null,
    },
  ],
};

const COVERAGE = {
  departmentId: 'dep_eng',
  departmentName: 'Engineering',
  from: '2026-12-08',
  to: '2026-12-21',
  rows: [
    {
      id: 'lv_1',
      person: { id: 'u_bikash', name: 'Bikash Thapa' },
      typeKey: 'annual',
      status: 'approved',
      from: '2026-12-09',
      to: '2026-12-10',
    },
  ],
  days: [
    { date: '2026-12-08', away: [] },
    { date: '2026-12-09', away: [{ id: 'u_bikash', name: 'Bikash Thapa' }] },
    { date: '2026-12-10', away: [{ id: 'u_bikash', name: 'Bikash Thapa' }] },
  ],
};

const WEEK = {
  departmentId: 'dep_eng',
  departmentName: 'Engineering',
  from: '2026-12-08',
  to: '2026-12-14',
  shift: { name: 'Day shift', startTime: '09:30', endTime: '18:00', workdayMinutes: 510 },
  rows: [
    {
      id: 'u_ramesh',
      name: 'Ramesh Adhikari',
      site: 'Kathmandu HQ',
      days: ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'].map(
        (date) => ({ date, status: 'scheduled' }),
      ),
    },
    {
      id: 'u_bikash',
      name: 'Bikash Thapa',
      site: 'Pokhara',
      days: ['2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-13', '2026-12-14'].map(
        (date) => ({ date, status: date === '2026-12-09' || date === '2026-12-10' ? 'leave' : 'scheduled' }),
      ),
    },
  ],
};

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <I18nextProvider i18n={i18n}>
        <MemoryRouter>
          <DepartmentAttendancePage />
        </MemoryRouter>
      </I18nextProvider>
    </QueryClientProvider>,
  );
}

describe('DepartmentAttendancePage', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fetchDepartmentAttendance.mockResolvedValue(REGISTER);
    fetchDepartmentCoverage.mockResolvedValue(COVERAGE);
    fetchDepartmentSchedule.mockResolvedValue(WEEK);
  });

  it("shows the department's register, its summary and the shift window", async () => {
    renderPage();

    expect((await screen.findAllByText('Ramesh Adhikari')).length).toBeGreaterThan(0);
    expect(screen.getByText('Priya Sharma')).toBeInTheDocument();
    expect(screen.getAllByText('Bikash Thapa').length).toBeGreaterThan(0);
    expect(screen.getByText('Day shift · 09:30–18:00')).toBeInTheDocument();
    expect(screen.getByText('09:34')).toBeInTheDocument();

    expect(fetchDepartmentAttendance).toHaveBeenCalledWith('dep_eng', expect.any(String));
    expect(fetchDepartmentCoverage).toHaveBeenCalledWith('dep_eng', {
      from: expect.any(String),
      days: 14,
    });
  });

  it('lays out a seven-day roster and marks the days someone is away', async () => {
    renderPage();

    expect(await screen.findByText('Week ahead')).toBeInTheDocument();
    expect(
      screen.getByText('Engineering: the roster for the next 7 days, with approved leave already marked.'),
    ).toBeInTheDocument();

    const roster = screen.getAllByRole('table')[1];
    expect(roster.querySelectorAll('thead th')).toHaveLength(8);
    expect(roster.querySelectorAll('tbody tr')).toHaveLength(2);
    expect(roster.querySelectorAll('tbody tr')[1].querySelectorAll('td')).toHaveLength(8);
    expect(within(roster).getAllByText('On leave')).toHaveLength(2);

    expect(fetchDepartmentSchedule).toHaveBeenCalledWith('dep_eng', expect.any(String));
  });

  it('puts approved leave on the days it spans', async () => {
    renderPage();

    expect(await screen.findByText('Leave in Engineering over the next 14 days.')).toBeInTheDocument();
    expect(screen.getByText('Annual leave · 9 Dec 2026 – 10 Dec 2026')).toBeInTheDocument();
    expect(screen.getAllByText('Bikash Thapa').length).toBeGreaterThan(1);
    // The 14-day window prints only the days someone is away.
    expect(screen.getAllByText('9 Dec 2026')).toHaveLength(1);
    expect(screen.queryByText('Nobody away')).toBeNull();
  });

  it('reads the register again for the day the manager picks', async () => {
    renderPage();

    await screen.findAllByText('Ramesh Adhikari');
    fireEvent.change(screen.getByLabelText('Date'), { target: { value: '2026-12-01' } });

    expect(fetchDepartmentAttendance).toHaveBeenLastCalledWith('dep_eng', '2026-12-01');
  });
});
