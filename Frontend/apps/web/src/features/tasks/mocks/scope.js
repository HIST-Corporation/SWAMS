import { authState } from '../../auth/mocks/authState.js';
import { FIXTURES } from '../../../mocks/fixtures.js';
import { teamLeadContext } from '../../../mocks/teamScope.js';

/**
 * Who is asking, and what they may see — the board's hierarchy scope (MOCK
 * server rules; the real API owns the same decisions). One session key decides
 * both: an HR/manager/owner session reads and writes every task, a team-lead
 * session reads and writes its pod's work (plus unassigned work it may hand
 * out), a staff session reads and writes only the work referred to them — tasks
 * in their own name plus tasks they are the reviewer of (§4.1 scope lens: the
 * server resolves the scope, the UI only echoes what came back).
 */

/** The signed-in fixture session as `{role, id, name, initials}`. */
export function sessionContext() {
  const key = authState.sessionKey ?? 'hr';
  const session = FIXTURES.sessions[key] ?? FIXTURES.session;
  return {
    role: session.principal?.role ?? 'hr',
    id: session.user?.id ?? null,
    name: session.user?.name ?? null,
    initials: session.user?.initials ?? null,
  };
}

/**
 * Resolve `?scope=` against the session. No parameter means the session's own
 * lens: staff → self, everyone else → all. A staff session asking for `all`
 * is refused rather than quietly narrowed, so the client learns the rule.
 * @returns {{ok: true, scope: string} | {ok: false, status: number, code: string, message: string}}
 */
export function resolveScope(param, ctx) {
  const scope = param ?? (ctx.role === 'staff' ? 'self' : ctx.role === 'team_lead' ? 'team' : 'all');
  if (!['self', 'team', 'all'].includes(scope)) {
    return {
      ok: false,
      status: 422,
      code: 'invalid_scope',
      message: 'Scope must be "self", "team" or "all".',
    };
  }
  if (scope === 'all' && ctx.role === 'staff') {
    return {
      ok: false,
      status: 403,
      code: 'scope_denied',
      message: 'This session can only see its own work.',
    };
  }
  // Only a team lead holds the team lens; nobody else may widen to it.
  if (scope === 'team' && ctx.role !== 'team_lead') {
    return {
      ok: false,
      status: 422,
      code: 'invalid_scope',
      message: 'This session has no team scope.',
    };
  }
  return { ok: true, scope };
}

/** `self`: my work; `team`: the pod's work plus unassigned work to hand out. */
export function inScope(task, ctx, scope) {
  if (scope === 'all') return true;
  if (scope === 'team') {
    const team = teamLeadContext();
    if (!team) return false;
    return (
      !task.assignee ||
      team.memberIds.includes(task.assignee.id) ||
      team.memberIds.includes(task.reviewer?.id)
    );
  }
  return task.assignee?.id === ctx.id || task.reviewer?.id === ctx.id;
}

/**
 * Writes follow the same hierarchy: staff move only their own/reviewed work and
 * a team lead only its pod's work — a task outside the pod is refused, not
 * silently edited. HR, managers and the owner keep the organization lens.
 */
export function canWrite(task, ctx) {
  if (ctx.role === 'staff') {
    return task.assignee?.id === ctx.id || task.reviewer?.id === ctx.id;
  }
  if (ctx.role === 'team_lead') return inScope(task, ctx, 'team');
  return true;
}

/** A team lead may only hand work to its own pod. */
export function canAssignTo(personId, ctx) {
  if (ctx.role !== 'team_lead') return true;
  if (!personId) return true;
  const team = teamLeadContext();
  return Boolean(team && team.memberIds.includes(personId));
}
