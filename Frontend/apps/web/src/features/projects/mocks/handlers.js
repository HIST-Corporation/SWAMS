import { http, HttpResponse } from 'msw';
import { isAuthorized } from '../../auth/mocks/authState.js';

const API = `${import.meta.env.VITE_API_URL ?? ''}/api/v1`;

const requestId = () => `mock_${Math.random().toString(36).slice(2, 10)}`;
const error = (status, code, message) =>
  HttpResponse.json({ code, message, requestId: requestId() }, { status });

/** MOCK ONLY fixtures — the real API scopes these to the session's department. */
const PROJECTS = [
  {
    id: 'proj_atlas',
    name: 'Atlas payroll rollout',
    description: 'Move payroll onto the Atlas service without missing a pay cycle.',
    status: 'active',
    department: { id: 'dep_engineering', name: 'Engineering' },
    lead: { id: 'u_ramesh', name: 'Ramesh Adhikari', initials: 'RA' },
    startDate: '2026-10-01',
    dueDate: '2027-01-15',
    milestones: [
      { id: 'ms_1', title: 'Schema and imports agreed', due: '2026-10-20', status: 'done', doneAt: '2026-10-19T00:00:00.000Z' },
      { id: 'ms_2', title: 'Parallel run with the old system', due: '2026-12-01', status: 'done', doneAt: '2026-11-30T00:00:00.000Z' },
      { id: 'ms_3', title: 'Cut over payroll', due: '2027-01-10', status: 'open', doneAt: null },
    ],
    risks: [
      { id: 'risk_1', title: 'Statutory filing format changes in January', severity: 'high', status: 'open', mitigation: '' },
      { id: 'risk_2', title: 'Two payroll admins still need training', severity: 'medium', status: 'open', mitigation: '' },
    ],
  },
  {
    id: 'proj_portal',
    name: 'Client portal redesign',
    description: 'A single portal for invoices, tickets and documents.',
    status: 'at_risk',
    department: { id: 'dep_engineering', name: 'Engineering' },
    lead: { id: 'u_anita', name: 'Anita Thapa', initials: 'AT' },
    startDate: '2026-11-02',
    dueDate: '2026-12-20',
    milestones: [
      { id: 'ms_4', title: 'Design review', due: '2026-11-20', status: 'done', doneAt: '2026-11-18T00:00:00.000Z' },
      { id: 'ms_5', title: 'Portal beta', due: '2026-12-10', status: 'open', doneAt: null },
    ],
    risks: [{ id: 'risk_3', title: 'Auth migration blocks the beta', severity: 'high', status: 'open', mitigation: '' }],
  },
];

const row = (project) => ({
  id: project.id,
  name: project.name,
  description: project.description,
  status: project.status,
  department: project.department,
  lead: project.lead,
  startDate: project.startDate,
  dueDate: project.dueDate,
  milestones: {
    total: project.milestones.length,
    done: project.milestones.filter((item) => item.status === 'done').length,
  },
  risks: {
    open: project.risks.filter((risk) => risk.status === 'open').length,
    high: project.risks.filter((risk) => risk.status === 'open' && risk.severity === 'high').length,
  },
});

let created = [];

/**
 * Project endpoints (MOCK ONLY). Department scope is not modelled here — the
 * real API decides it; these handlers keep the screens usable offline.
 */
export const projectHandlers = [
  http.get(`${API}/projects`, ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    return HttpResponse.json({ rows: [...PROJECTS, ...created].map(row) });
  }),

  http.get(`${API}/projects/:id`, ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const project = [...PROJECTS, ...created].find((item) => item.id === params.id);
    if (!project) return error(404, 'not_found', 'Project not found.');
    return HttpResponse.json({ project: { ...row(project), milestones: project.milestones, risks: project.risks } });
  }),

  http.post(`${API}/projects`, async ({ request }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const body = await request.json();
    const name = String(body.name ?? '').trim();
    if (!name) return error(422, 'invalid_name', 'A project name is 1–80 characters.');
    const project = {
      id: `proj_${Math.random().toString(36).slice(2, 8)}`,
      name,
      description: '',
      status: 'planning',
      department: { id: 'dep_engineering', name: 'Engineering' },
      lead: null,
      startDate: null,
      dueDate: body.dueDate ?? null,
      milestones: [],
      risks: [],
    };
    created = [...created, project];
    return HttpResponse.json({ project: { ...row(project), milestones: [], risks: [] } }, { status: 201 });
  }),

  http.patch(`${API}/projects/:id/milestones/:milestoneId`, async ({ request, params }) => {
    if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
    const project = [...PROJECTS, ...created].find((item) => item.id === params.id);
    if (!project) return error(404, 'not_found', 'Project not found.');
    const body = await request.json();
    const milestone = project.milestones.find((item) => item.id === params.milestoneId);
    if (!milestone) return error(404, 'not_found', 'Milestone not found.');
    milestone.status = body.status === 'done' ? 'done' : 'open';
    milestone.doneAt = milestone.status === 'done' ? new Date().toISOString() : null;
    return HttpResponse.json({ project: { ...row(project), milestones: project.milestones, risks: project.risks } });
  }),
];
