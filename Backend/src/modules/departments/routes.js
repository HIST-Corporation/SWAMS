// @ts-check
/**
 * Departments module — the department record, its people and its teams.
 *
 * Scope is the session's, never a filter the client sends: HR and the owner
 * read and edit any department in the org; a manager reads and edits only the
 * department they are assigned to; everyone else is refused. The manager board
 * and the team directory read the same tables, so the numbers agree.
 */
import { Router } from 'express';
import { asyncHandler } from '../../common/async-handler.js';
import { prisma } from '../../db/prisma.js';
import { requirePermission } from '../../middleware/auth.js';
import { forbidden, notFound, unprocessable } from '../../common/errors.js';
import { audit } from '../../middleware/audit.js';
import { nepalToday } from '../../common/time.js';

const router = Router();

/** Roles whose scope is the whole organization. */
const ORG_WIDE = new Set(['hr', 'owner', 'super_admin']);

/**
 * A department is readable/editable by HR and the owner, and by the manager
 * whose department it is. No id turns an out-of-scope department reachable.
 * @param {{ role: string, departmentId?: string | null }} principal
 * @param {string} departmentId
 */
function assertDepartmentScope(principal, departmentId) {
  if (ORG_WIDE.has(principal.role)) return;
  if (principal.role === 'manager' && principal.departmentId === departmentId) return;
  throw forbidden('out_of_scope', 'This department is outside your scope.');
}

/** Department display names ("HR") become the directory keys screens print. */
const deptKey = (name) => (name ? name.toLowerCase() : '');

/** @param {string} id @param {string} orgId */
async function findDepartment(id, orgId) {
  const department = await prisma.department.findFirst({
    where: { id, orgId },
    select: {
      id: true,
      name: true,
      description: true,
      managerId: true,
      manager: { select: { id: true, name: true, initials: true } },
    },
  });
  if (!department) throw notFound('Department not found.');
  return department;
}

/**
 * GET /departments/:id — the record, its manager, headcount and teams.
 * @type {import('express').RequestHandler}
 */
const getDepartment = asyncHandler(async (req, res) => {
  assertDepartmentScope(req.principal, req.params.id);
  const { orgId } = req.principal;

  const department = await findDepartment(req.params.id, orgId);
  const [headcount, teams] = await Promise.all([
    prisma.user.count({ where: { orgId, departmentId: department.id, active: true } }),
    prisma.team.findMany({
      where: { orgId, departmentId: department.id },
      select: {
        id: true,
        name: true,
        lead: { select: { id: true, name: true, initials: true } },
        _count: { select: { members: true } },
      },
      orderBy: { name: 'asc' },
    }),
  ]);

  return res.json({
    department: {
      id: department.id,
      name: department.name,
      description: department.description,
      manager: department.manager,
      headcount,
      teams: teams.map((team) => ({
        id: team.id,
        name: team.name,
        lead: team.lead,
        members: team._count.members,
      })),
    },
  });
});

/**
 * GET /departments/:id/members — presence and open task load, department-scoped.
 * @type {import('express').RequestHandler}
 */
const listMembers = asyncHandler(async (req, res) => {
  assertDepartmentScope(req.principal, req.params.id);
  const { orgId } = req.principal;
  const today = nepalToday();

  const department = await findDepartment(req.params.id, orgId);
  const people = await prisma.user.findMany({
    where: { orgId, departmentId: department.id, active: true },
    select: {
      id: true,
      name: true,
      initials: true,
      jobKey: true,
      site: true,
      lastSeenAt: true,
    },
    orderBy: { name: 'asc' },
  });

  const [sessions, leaves, taskCounts] = await Promise.all([
    prisma.attendanceSession.findMany({
      where: { orgId, date: today, userId: { in: people.map((person) => person.id) } },
      select: { userId: true, clockIn: true, clockOut: true, status: true },
    }),
    prisma.leaveRequest.findMany({
      where: {
        orgId,
        status: 'approved',
        from: { lte: today },
        to: { gte: today },
        requesterId: { in: people.map((person) => person.id) },
      },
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
      dept: deptKey(department.name),
      site: person.site,
      presence,
      status: person.lastSeenAt && person.lastSeenAt.getTime() > staleAfter ? 'online' : 'offline',
      tasks: taskCount.get(person.id) ?? 0,
    };
  });

  return res.json({ departmentId: department.id, rows });
});

/** @param {unknown} value */
const text = (value) => (typeof value === 'string' ? value.trim() : '');

/**
 * PATCH /departments/:id — rename, describe or hand the department to a manager.
 * @type {import('express').RequestHandler}
 */
const updateDepartment = asyncHandler(async (req, res) => {
  assertDepartmentScope(req.principal, req.params.id);
  const { orgId } = req.principal;
  const department = await findDepartment(req.params.id, orgId);
  const body = req.body ?? {};
  const data = {};

  if ('name' in body) {
    const name = text(body.name);
    if (name.length < 1 || name.length > 60) {
      throw unprocessable('invalid_name', 'A department name is 1–60 characters.');
    }
    const clash = await prisma.department.findFirst({
      where: { orgId, name, id: { not: department.id } },
      select: { id: true },
    });
    if (clash) throw unprocessable('name_taken', 'Another department already has this name.');
    data.name = name;
  }

  if ('description' in body) {
    if (body.description !== null && typeof body.description !== 'string') {
      throw unprocessable('invalid_description', 'A description is text or null.');
    }
    const description = body.description === null ? null : body.description.trim().slice(0, 280);
    data.description = description ? description : null;
  }

  if ('managerId' in body) {
    if (body.managerId === null) {
      data.managerId = null;
    } else {
      const manager = await prisma.user.findFirst({
        where: { id: String(body.managerId), orgId, departmentId: department.id, active: true },
        select: { id: true },
      });
      if (!manager) {
        throw unprocessable('invalid_manager', 'The manager must be an active member of this department.');
      }
      data.managerId = manager.id;
    }
  }

  if (Object.keys(data).length === 0) {
    throw unprocessable('no_change', 'Nothing to update.');
  }

  await prisma.department.update({ where: { id: department.id }, data });
  await audit(req, 'department', 'profileUpdated', { departmentId: department.id, fields: Object.keys(data) });

  const updated = await findDepartment(department.id, orgId);
  const headcount = await prisma.user.count({
    where: { orgId, departmentId: department.id, active: true },
  });
  const teams = await prisma.team.findMany({
    where: { orgId, departmentId: department.id },
    select: {
      id: true,
      name: true,
      lead: { select: { id: true, name: true, initials: true } },
      _count: { select: { members: true } },
    },
    orderBy: { name: 'asc' },
  });

  return res.json({
    department: {
      id: updated.id,
      name: updated.name,
      description: updated.description,
      manager: updated.manager,
      headcount,
      teams: teams.map((team) => ({
        id: team.id,
        name: team.name,
        lead: team.lead,
        members: team._count.members,
      })),
    },
  });
});

router.get('/:id', requirePermission('team.read'), getDepartment);
router.get('/:id/members', requirePermission('team.read'), listMembers);
router.patch('/:id', requirePermission('team.manage'), updateDepartment);

export default router;
