import { personById } from '../../../mocks/fixtures.js';

/** Resolve a roster id to the small employee shape performance screens show. */
function person(id) {
  const p = personById(id);
  return { id: p.id, name: p.name, initials: p.initials };
}

export const CYCLE_STATUSES = ['draft', 'active', 'closed'];
export const GOAL_STATUSES = ['on_track', 'at_risk', 'achieved'];

/** Sample appraisal cycles (MOCK ONLY — no ratings are calculated here). */
export const CYCLES = [
  {
    id: 'cyc_2026_h1',
    name: 'Mid-year review 2026',
    start: '2026-07-01',
    end: '2026-12-31',
    reviewDue: '2026-12-15',
    status: 'active',
    participants: 6,
  },
  {
    id: 'cyc_2025_h2',
    name: 'Year-end review 2025',
    start: '2025-07-01',
    end: '2025-12-31',
    reviewDue: '2025-12-20',
    status: 'closed',
    participants: 5,
  },
  {
    id: 'cyc_2026_annual',
    name: 'Annual review 2026',
    start: '2026-01-01',
    end: '2026-12-31',
    reviewDue: '2027-01-15',
    status: 'draft',
    participants: 0,
  },
];

export const GOALS = [
  {
    id: 'goal_1',
    cycleId: 'cyc_2026_h1',
    employee: person('u_priya'),
    title: 'Ship the design-system audit',
    weight: 30,
    progress: 70,
    status: 'on_track',
  },
  {
    id: 'goal_2',
    cycleId: 'cyc_2026_h1',
    employee: person('u_priya'),
    title: 'Reduce hand-off defects by 25%',
    weight: 40,
    progress: 45,
    status: 'on_track',
  },
  {
    id: 'goal_3',
    cycleId: 'cyc_2026_h1',
    employee: person('u_anita'),
    title: 'Complete frontend accessibility pass',
    weight: 50,
    progress: 35,
    status: 'at_risk',
  },
  {
    id: 'goal_4',
    cycleId: 'cyc_2025_h2',
    employee: person('u_ramesh'),
    title: 'Deliver the payments migration',
    weight: 60,
    progress: 100,
    status: 'achieved',
  },
  {
    id: 'goal_5',
    cycleId: 'cyc_2026_h1',
    employee: person('u_james'),
    title: 'Cut deploy time below 8 minutes',
    weight: 25,
    progress: 80,
    status: 'on_track',
  },
];

export const REVIEWS = [
  {
    id: 'rev_1',
    cycleId: 'cyc_2026_h1',
    employee: person('u_priya'),
    manager: person('u_ramesh'),
    status: 'in_progress',
    rating: null,
    summary: '',
    updatedAt: '2026-11-10',
  },
  {
    id: 'rev_2',
    cycleId: 'cyc_2026_h1',
    employee: person('u_anita'),
    manager: person('u_ramesh'),
    status: 'pending',
    rating: null,
    summary: '',
    updatedAt: '2026-11-08',
  },
  {
    id: 'rev_3',
    cycleId: 'cyc_2026_h1',
    employee: person('u_james'),
    manager: person('u_sarah'),
    status: 'completed',
    rating: 4,
    summary: 'Reliable delivery; documentation could be stronger.',
    updatedAt: '2026-11-18',
  },
  {
    id: 'rev_4',
    cycleId: 'cyc_2025_h2',
    employee: person('u_ramesh'),
    manager: person('u_sarah'),
    status: 'completed',
    rating: 5,
    summary: 'Led the payments migration end to end.',
    updatedAt: '2025-12-18',
  },
  {
    id: 'rev_5',
    cycleId: 'cyc_2026_h1',
    employee: person('u_tina'),
    manager: person('u_sarah'),
    status: 'cancelled',
    rating: null,
    summary: 'Cycle reassigned after a team move.',
    updatedAt: '2026-11-12',
  },
];
