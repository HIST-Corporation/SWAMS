// @ts-check
/**
 * Team module — the live directory the team screens read. Scope is the
 * session's, not a filter the client sends: a team lead sees the pod they
 * actually coordinate (the teams they lead or belong to); every other role
 * reads the company roster. Presence and task load come from the same tables
 * the attendance board and the task board read, so the screens agree.
 */
import { Router } from 'express';
import { asyncHandler } from '../../common/async-handler.js';
import { prisma } from '../../db/prisma.js';
import { requirePermission } from '../../middleware/auth.js';
import { nepalToday } from '../../common/time.js';

const router = Router();

/** Department display names ("HR") become the keys the directory prints. */
const deptKey = (name) => (name ? name.toLowerCase() : '');

/** The person's teams, whether they lead them or work in them. */
async function teamIdsFor(userId, orgId) {
  const person = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      memberTeams: { where: { orgId }, select: { id: true } },
      leadingTeams: { where: { orgId }, select: { id: true } },
    },
  });
  if (!person) return [];
  return [...new Set([...person.memberTeams, ...person.leadingTeams].map((team) => team.id))];
}

/** GET /team — availability and open task load across the session's scope. */
async function teamDirectory(req, res) {
  const { orgId, userId, role } = req.principal;
  const today = nepalToday();

  let scope = 'organization';
  let where = { orgId };
  if (role === 'team_lead') {
    const teamIds = await teamIdsFor(userId, orgId);
    if (teamIds.length > 0) {
      scope = 'team';
      where = {
        orgId,
        OR: [
          { memberTeams: { some: { id: { in: teamIds } } } },
          { leadingTeams: { some: { id: { in: teamIds } } } },
        ],
      };
    }
  }

  const people = await prisma.user.findMany({
    where,
    select: {
      id: true,
      name: true,
      initials: true,
      jobKey: true,
      site: true,
      lastSeenAt: true,
      department: { select: { name: true } },
    },
    orderBy: { name: 'asc' },
  });

  const [sessions, leaves, taskCounts] = await Promise.all([
    prisma.attendanceSession.findMany({
      where: { orgId, date: today },
      select: { userId: true, clockIn: true, clockOut: true, status: true },
    }),
    prisma.leaveRequest.findMany({
      where: { orgId, status: 'approved', from: { lte: today }, to: { gte: today } },
      select: { requesterId: true },
    }),
    prisma.task.groupBy({
      by: ['assigneeId'],
      where: {
        orgId,
        closedAt: null,
        lane: { not: 'done' },
        assigneeId: { in: people.map((person) => person.id) },
      },
      _count: { _all: true },
    }),
  ]);

  const sessionByUser = new Map(sessions.map((session) => [session.userId, session]));
  const onLeave = new Set(leaves.map((leave) => leave.requesterId));
  const taskCount = new Map(taskCounts.map((row) => [row.assigneeId, row._count._all]));
  const staleAfter = Date.now() - 15 * 60_000;

  const rows = people.map((person) => {
    const session = sessionByUser.get(person.id);
    let presence = 'out';
    if (onLeave.has(person.id)) presence = 'leave';
    else if (session?.clockIn && !session.clockOut) {
      presence = session.status === 'late' ? 'late' : 'in';
    }
    return {
      id: person.id,
      name: person.name,
      initials: person.initials,
      roleKey: person.jobKey,
      dept: deptKey(person.department?.name),
      site: person.site,
      presence,
      status: person.lastSeenAt && person.lastSeenAt.getTime() > staleAfter ? 'online' : 'offline',
      tasks: taskCount.get(person.id) ?? 0,
    };
  });

  return res.json({ scope, rows });
}

router.get('/', requirePermission('team.read'), asyncHandler(teamDirectory));

export default router;
