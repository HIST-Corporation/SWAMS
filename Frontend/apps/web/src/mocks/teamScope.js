/**
 * Team scope for the mock server (MOCK ONLY).
 *
 * The Team Lead is a first-line leader of one operational pod. That pod is
 * DATA here — a lead and its members — not a hardcoded page filter: tasks,
 * attendance, leave and the dashboard all resolve the signed-in session's pod
 * and then scope their rows to it. A manager/HR session never narrows this way;
 * a staff session stays on `self`.
 *
 * The pod is the engineering team the attendance board already described as
 * "the reviewer's own team", so one screen cannot invent a team another screen
 * has never heard of.
 */
import { authState } from '../features/auth/mocks/authState.js';
import { FIXTURES, personById } from './fixtures.js';

export const TEAM_PODS = [
  {
    id: 'pod_engineering',
    leadId: 'u_anita',
    memberIds: ['u_anita', 'u_priya', 'u_james', 'u_tina', 'u_prakash', 'u_sunita', 'u_bibek'],
  },
];

/** The signed-in fixture session: who they are and the role they act with. */
export function sessionIdentity() {
  const session = FIXTURES.sessions[authState.sessionKey ?? 'hr'] ?? FIXTURES.session;
  return {
    id: session.user?.id ?? null,
    name: session.user?.name ?? null,
    role: session.principal?.role ?? 'hr',
  };
}

/** The pod a person belongs to, whether they lead it or work in it. */
export function podForUser(userId) {
  return (
    TEAM_PODS.find((pod) => pod.leadId === userId || pod.memberIds.includes(userId)) ?? null
  );
}

/**
 * The pod a team-lead session is responsible for, or `null` for every other
 * role. Never the first pod in the list: the session's own user decides.
 */
export function teamLeadContext() {
  const { id, role } = sessionIdentity();
  if (role !== 'team_lead') return null;
  const pod = podForUser(id);
  if (!pod) return null;
  const members = pod.memberIds
    .map((memberId) => personById(memberId))
    .filter(Boolean)
    .map(({ id: memberId, name, initials, site }) => ({ id: memberId, name, initials, site }));
  return {
    id: pod.id,
    leadId: pod.leadId,
    memberIds: pod.memberIds,
    memberNames: members.map((member) => member.name),
    members,
  };
}
