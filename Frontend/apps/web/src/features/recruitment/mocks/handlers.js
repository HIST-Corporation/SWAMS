import { http, HttpResponse } from 'msw';
import { can } from '@swams/permissions';
import { authState, isAuthorized } from '../../auth/mocks/authState.js';
import { FIXTURES } from '../../../mocks/fixtures.js';
import { hireCandidate } from '../../../mocks/peopleStore.js';
import { CANDIDATES_SEED, INTERVIEWS_SEED, JOBS_SEED, PIPELINE_STAGES } from './fixtures.js';

const API = `${import.meta.env.VITE_API_URL ?? ''}/api/v1`;

function requestId() {
  return `mock_${Math.random().toString(36).slice(2, 10)}`;
}

function error(status, code, message) {
  return HttpResponse.json({ code, message, requestId: requestId() }, { status });
}

function session() {
  const fixture = FIXTURES.sessions[authState.sessionKey ?? 'hr'] ?? FIXTURES.session;
  return { principal: fixture.principal, user: fixture.user };
}

function guard(request) {
  if (!isAuthorized(request)) return error(401, 'unauthenticated', 'Sign in to continue.');
  if (!can(session().principal, 'recruitment.manage')) {
    return error(403, 'not_permitted', 'This action needs recruitment permission.');
  }
  return null;
}

export const recruitmentStore = {
  jobs: JOBS_SEED.map((row) => ({ ...row })),
  candidates: CANDIDATES_SEED.map((row) => ({ ...row })),
  interviews: INTERVIEWS_SEED.map((row) => ({ ...row })),
};

export function resetRecruitmentStore() {
  recruitmentStore.jobs = JOBS_SEED.map((row) => ({ ...row }));
  recruitmentStore.candidates = CANDIDATES_SEED.map((row) => ({ ...row }));
  recruitmentStore.interviews = INTERVIEWS_SEED.map((row) => ({ ...row }));
}

const JOB_STATUSES = ['open', 'paused', 'closed'];

/**
 * Recruitment mock handlers (MOCK ONLY).
 *
 * Rules:
 *  - all routes require the bearer token and `recruitment.manage`
 *  - a stage move is validated against PIPELINE_STAGES; rejection needs a note
 *  - `hired` creates the employee through the shared people store exactly once
 *    and stamps `employeeId` on the candidate (no duplicate people)
 *  - an interview needs a candidate, a date-time, a mode and an interviewer
 */
export const recruitmentHandlers = [
  http.get(`${API}/recruitment/jobs`, ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    return HttpResponse.json({ rows: recruitmentStore.jobs });
  }),

  http.post(`${API}/recruitment/jobs`, async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    if (!body?.titleKey || !body?.dept || !body?.designationKey) {
      return error(422, 'invalid_job', 'A job needs a title, department and designation.');
    }
    if (!Number(body.openings) || Number(body.openings) < 1) {
      return error(422, 'openings_required', 'Open at least one position.');
    }
    const job = {
      id: `job_${Math.random().toString(36).slice(2, 8)}`,
      titleKey: body.titleKey,
      dept: body.dept,
      designationKey: body.designationKey,
      employmentType: body.employmentType ?? 'full_time',
      site: body.site ?? '',
      openings: Number(body.openings),
      status: 'open',
      postedAt: new Date().toISOString().slice(0, 10),
      hiringManagerId: body.hiringManagerId ?? null,
    };
    recruitmentStore.jobs.unshift(job);
    return HttpResponse.json({ job }, { status: 201 });
  }),

  http.patch(`${API}/recruitment/jobs/:id`, async ({ request, params }) => {
    const denied = guard(request);
    if (denied) return denied;
    const job = recruitmentStore.jobs.find((row) => row.id === params.id);
    if (!job) return error(404, 'not_found', 'That job opening no longer exists.');
    const body = await request.json().catch(() => null);
    if (body?.status && !JOB_STATUSES.includes(body.status)) {
      return error(422, 'invalid_status', 'Unknown job status.');
    }
    for (const key of ['titleKey', 'dept', 'designationKey', 'employmentType', 'site', 'status']) {
      if (body?.[key] !== undefined) job[key] = body[key];
    }
    if (body?.openings !== undefined) {
      if (!Number(body.openings) || Number(body.openings) < 1) {
        return error(422, 'openings_required', 'Open at least one position.');
      }
      job.openings = Number(body.openings);
    }
    return HttpResponse.json({ job });
  }),

  http.get(`${API}/recruitment/candidates`, ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    const jobId = new URL(request.url).searchParams.get('jobId');
    const rows = recruitmentStore.candidates.filter((row) => !jobId || row.jobId === jobId);
    return HttpResponse.json({ rows });
  }),

  http.post(`${API}/recruitment/candidates`, async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    if (!body?.name?.trim()) return error(422, 'name_required', 'Add the candidate’s name.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body?.email ?? '')) {
      return error(422, 'email_invalid', 'Add a valid email address.');
    }
    if (!recruitmentStore.jobs.some((job) => job.id === body.jobId)) {
      return error(422, 'job_required', 'Choose the job this candidate applied for.');
    }
    const candidate = {
      id: `cand_${Math.random().toString(36).slice(2, 8)}`,
      name: body.name.trim(),
      email: body.email.trim().toLowerCase(),
      phone: body.phone?.trim() ?? '',
      jobId: body.jobId,
      stage: 'applied',
      source: body.source ?? 'careersPage',
      appliedAt: new Date().toISOString().slice(0, 10),
      rating: null,
      note: body.note?.trim() ?? '',
    };
    recruitmentStore.candidates.unshift(candidate);
    return HttpResponse.json({ candidate }, { status: 201 });
  }),

  http.post(`${API}/recruitment/candidates/:id/stage`, async ({ request, params }) => {
    const denied = guard(request);
    if (denied) return denied;
    const candidate = recruitmentStore.candidates.find((row) => row.id === params.id);
    if (!candidate) return error(404, 'not_found', 'That candidate no longer exists.');
    const body = await request.json().catch(() => null);
    if (!PIPELINE_STAGES.includes(body?.stage)) {
      return error(422, 'invalid_stage', 'Unknown pipeline stage.');
    }
    if (body.stage === 'hired' && candidate.employeeId) {
      return error(409, 'already_hired', 'This candidate already has an employee record.');
    }
    if (candidate.stage === body.stage) {
      return error(422, 'no_change', 'That candidate is already in this stage.');
    }
    if (body.stage === 'rejected' && !body.note?.trim()) {
      return error(422, 'note_required', 'Record why the candidate was rejected.');
    }
    if (body.stage === 'hired') {
      const job = recruitmentStore.jobs.find((row) => row.id === candidate.jobId);
      const person = hireCandidate(
        {
          ...candidate,
          dept: job?.dept ?? 'engineering',
          designationKey: job?.designationKey ?? 'frontend',
          employmentType: job?.employmentType ?? 'full_time',
          site: job?.site ?? 'Baneshwor',
        },
        session().user,
      );
      candidate.employeeId = person.id;
    }
    candidate.stage = body.stage;
    if (body.note !== undefined) candidate.note = body.note.trim();
    return HttpResponse.json({ candidate });
  }),

  http.get(`${API}/recruitment/interviews`, ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    return HttpResponse.json({ rows: recruitmentStore.interviews });
  }),

  http.post(`${API}/recruitment/interviews`, async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    const candidate = recruitmentStore.candidates.find((row) => row.id === body?.candidateId);
    if (!candidate) return error(422, 'candidate_required', 'Choose a candidate.');
    if (!body?.at || Number.isNaN(Date.parse(body.at))) {
      return error(422, 'invalid_time', 'Choose a valid interview time.');
    }
    if (!body?.interviewer?.trim()) {
      return error(422, 'interviewer_required', 'Name the interviewer.');
    }
    const interview = {
      id: `int_${Math.random().toString(36).slice(2, 8)}`,
      candidateId: candidate.id,
      jobId: candidate.jobId,
      at: new Date(body.at).toISOString(),
      mode: body.mode ?? 'video',
      interviewer: body.interviewer.trim(),
      status: 'scheduled',
    };
    recruitmentStore.interviews.unshift(interview);
    if (candidate.stage === 'applied' || candidate.stage === 'screening' || candidate.stage === 'shortlisted') {
      candidate.stage = 'interview';
    }
    return HttpResponse.json({ interview, candidate }, { status: 201 });
  }),

  http.patch(`${API}/recruitment/interviews/:id`, async ({ request, params }) => {
    const denied = guard(request);
    if (denied) return denied;
    const interview = recruitmentStore.interviews.find((row) => row.id === params.id);
    if (!interview) return error(404, 'not_found', 'That interview no longer exists.');
    const body = await request.json().catch(() => null);
    if (!['scheduled', 'completed', 'cancelled'].includes(body?.status)) {
      return error(422, 'invalid_status', 'Unknown interview status.');
    }
    interview.status = body.status;
    return HttpResponse.json({ interview });
  }),
];
