import { http, HttpResponse } from 'msw';
import { can } from '@swams/permissions';
import { authState, isAuthorized } from '../../auth/mocks/authState.js';
import { FIXTURES } from '../../../mocks/fixtures.js';
import { POLICIES, TEMPLATES } from './fixtures.js';
import { POLICY_CATEGORIES, POLICY_STATUSES } from '../constants.js';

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
  if (!can(session().principal, 'users.manage')) {
    return error(403, 'not_permitted', 'Policy administration needs people permission.');
  }
  return null;
}

const clone = (value) => JSON.parse(JSON.stringify(value));
const iso = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value ?? '');

export const policiesStore = {
  policies: clone(POLICIES),
  templates: clone(TEMPLATES),
};

export function resetPoliciesStore() {
  policiesStore.policies = clone(POLICIES);
  policiesStore.templates = clone(TEMPLATES);
}

/**
 * HR policies mock (MOCK ONLY).
 *
 * Rules:
 *  - requires `users.manage` on every route
 *  - publish needs an effective date and summary; archive needs a reason
 *  - archived and published records are never deleted (history stays readable)
 *  - templates are text records, not uploaded files
 */
export const policiesHandlers = [
  http.get(`${API}/policies`, ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    return HttpResponse.json({
      policies: policiesStore.policies,
      templates: policiesStore.templates,
    });
  }),

  http.post(`${API}/policies`, async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    if (!body?.title?.trim()) return error(422, 'title_required', 'Give the policy a title.');
    if (!POLICY_CATEGORIES.includes(body.category)) {
      return error(422, 'category_required', 'Choose a policy category.');
    }
    if (!iso(body.effectiveDate)) {
      return error(422, 'effective_date_required', 'Choose the effective date.');
    }
    if (body.reviewDue && (!iso(body.reviewDue) || body.reviewDue < body.effectiveDate)) {
      return error(422, 'review_date_invalid', 'Review due must be on or after the effective date.');
    }
    const version = body.version?.trim() || '1.0';
    const duplicate = policiesStore.policies.some(
      (policy) => policy.title.toLowerCase() === body.title.trim().toLowerCase() && policy.version === version,
    );
    if (duplicate) return error(409, 'version_exists', 'That title and version already exist.');
    const policy = {
      id: `pol_${Math.random().toString(36).slice(2, 8)}`,
      title: body.title.trim(),
      category: body.category,
      version,
      status: 'draft',
      owner: session().user?.name ?? 'HR',
      effectiveDate: body.effectiveDate,
      reviewDue: body.reviewDue || null,
      summary: body.summary?.trim() ?? '',
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    policiesStore.policies.unshift(policy);
    return HttpResponse.json({ policy }, { status: 201 });
  }),

  http.patch(`${API}/policies/:id`, async ({ request, params }) => {
    const denied = guard(request);
    if (denied) return denied;
    const policy = policiesStore.policies.find((row) => row.id === params.id);
    if (!policy) return error(404, 'not_found', 'That policy record no longer exists.');
    const body = await request.json().catch(() => null);
    if (body?.status !== undefined) {
      if (!POLICY_STATUSES.includes(body.status)) return error(422, 'invalid_status', 'Unknown policy status.');
      if (body.status === policy.status) return error(422, 'no_change', 'That policy is already in this status.');
      if (body.status === 'published') {
        if (!iso(policy.effectiveDate) || !policy.summary?.trim()) {
          return error(422, 'summary_required', 'Add an effective date and summary before publishing.');
        }
      }
      if (body.status === 'archived' && !body.reason?.trim()) {
        return error(422, 'reason_required', 'Record why the policy is archived.');
      }
      policy.status = body.status;
      if (body.reason?.trim()) policy.summary = `${policy.summary} — Archived: ${body.reason.trim()}`;
    }
    for (const key of ['title', 'version', 'summary', 'effectiveDate', 'reviewDue']) {
      if (body?.[key] !== undefined && policy.status !== 'archived') policy[key] = body[key];
    }
    policy.updatedAt = new Date().toISOString().slice(0, 10);
    return HttpResponse.json({ policy });
  }),

  http.post(`${API}/policies/templates`, async ({ request }) => {
    const denied = guard(request);
    if (denied) return denied;
    const body = await request.json().catch(() => null);
    if (!body?.name?.trim()) return error(422, 'name_required', 'Give the template a name.');
    if (!POLICY_CATEGORIES.includes(body.category)) {
      return error(422, 'category_required', 'Choose a template category.');
    }
    if (!body?.description?.trim()) {
      return error(422, 'description_required', 'Describe what the template is for.');
    }
    const template = {
      id: `tpl_${Math.random().toString(36).slice(2, 8)}`,
      name: body.name.trim(),
      category: body.category,
      description: body.description.trim(),
      updatedAt: new Date().toISOString().slice(0, 10),
    };
    policiesStore.templates.unshift(template);
    return HttpResponse.json({ template }, { status: 201 });
  }),
];
