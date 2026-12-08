// @ts-check
/**
 * Department attendance and leave coverage — read-only views over the
 * attendance and leave tables the existing screens already own. Nothing here
 * writes: punches and decisions stay on their own routes, so a manager cannot
 * reach a wider write through a department lens.
 */
import { asyncHandler } from '../../common/async-handler.js';
import { prisma } from '../../db/prisma.js';
import { unprocessable } from '../../common/errors.js';
import { nepalToday } from '../../common/time.js';
import { assertDepartmentScope, findDepartment } from './scope.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 60;

/** Calendar-day arithmetic on the date strings the schema stores. */
function shiftDate(date, offset) {
  const day = new Date(`${date}T12:00:00.000Z`);
  day.setUTCDate(day.getUTCDate() + offset);
  return day.toISOString().slice(0, 10);
}

/** Nepal wall-clock time on a stored timestamp, as HH:mm. */
function clockText(value) {
  if (!value) return null;
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kathmandu',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(value);
}

/** The department's active people, the only rows these views may return. */
function peopleOf(orgId, departmentId) {
  return prisma.user.findMany({
    where: { orgId, departmentId, active: true },
    select: { id: true, name: true, initials: true, jobKey: true, site: true },
    orderBy: { name: 'asc' },
  });
}

/** GET /departments/:id/attendance?date= — today's register, day by day. */
export const departmentAttendance = asyncHandler(async (req, res) => {
  assertDepartmentScope(req.principal, req.params.id);
  const { orgId } = req.principal;
  const date = typeof req.query.date === 'string' ? req.query.date : nepalToday();
  if (!DATE_RE.test(date)) {
    throw unprocessable('invalid_date', 'The date is a calendar date (YYYY-MM-DD).');
  }

  const department = await findDepartment(req.params.id, orgId);
  const people = await peopleOf(orgId, department.id);
  const ids = people.map((person) => person.id);
  const [sessions, leaves, shift] = await Promise.all([
    prisma.attendanceSession.findMany({
      where: { orgId, date, userId: { in: ids } },
      select: { userId: true, clockIn: true, clockOut: true, workedMinutes: true, status: true },
    }),
    prisma.leaveRequest.findMany({
      where: {
        orgId,
        status: 'approved',
        from: { lte: date },
        to: { gte: date },
        requesterId: { in: ids },
      },
      select: { requesterId: true, typeKey: true },
    }),
    prisma.shift.findFirst({ where: { orgId }, orderBy: { createdAt: 'asc' } }),
  ]);

  const sessionOf = new Map(sessions.map((session) => [session.userId, session]));
  const leaveOf = new Map(leaves.map((leave) => [leave.requesterId, leave.typeKey]));
  const summary = { headcount: people.length, in: 0, late: 0, leave: 0, absent: 0 };

  const rows = people.map((person) => {
    const session = sessionOf.get(person.id);
    let status = 'absent';
    if (leaveOf.has(person.id)) status = 'leave';
    else if (session?.clockIn) status = session.status === 'late' ? 'late' : 'in';
    summary[status] += 1;
    return {
      id: person.id,
      name: person.name,
      initials: person.initials,
      roleKey: person.jobKey,
      site: person.site,
      status,
      leaveType: leaveOf.get(person.id) ?? null,
      clockIn: clockText(session?.clockIn),
      clockOut: clockText(session?.clockOut),
      workedMinutes: session?.workedMinutes ?? null,
    };
  });

  return res.json({
    departmentId: department.id,
    date,
    shift: shift
      ? {
          name: shift.name,
          startTime: shift.startTime,
          endTime: shift.endTime,
          workdayMinutes: shift.workdayMinutes,
        }
      : { name: 'General', startTime: '09:00', endTime: '17:30', workdayMinutes: 480 },
    summary,
    rows,
  });
});

/** GET /departments/:id/coverage?from=&days= — who is away, date by date. */
export const departmentCoverage = asyncHandler(async (req, res) => {
  assertDepartmentScope(req.principal, req.params.id);
  const { orgId } = req.principal;
  const from = typeof req.query.from === 'string' ? req.query.from : nepalToday();
  if (!DATE_RE.test(from)) {
    throw unprocessable('invalid_date', 'The start date is a calendar date (YYYY-MM-DD).');
  }
  const requested = Number(req.query.days ?? 14);
  const days = Number.isInteger(requested) ? Math.min(Math.max(requested, 1), MAX_DAYS) : 14;
  const to = shiftDate(from, days - 1);

  const department = await findDepartment(req.params.id, orgId);
  const people = await peopleOf(orgId, department.id);
  const leaves = await prisma.leaveRequest.findMany({
    where: {
      orgId,
      status: { in: ['approved', 'pending'] },
      from: { lte: to },
      to: { gte: from },
      requesterId: { in: people.map((person) => person.id) },
    },
    select: { id: true, requesterId: true, typeKey: true, from: true, to: true, days: true, status: true },
    orderBy: [{ from: 'asc' }, { requesterId: 'asc' }],
  });

  const personOf = new Map(people.map((person) => [person.id, person]));
  const approved = leaves.filter((leave) => leave.status === 'approved');
  const rows = leaves.map((leave) => ({
    id: leave.id,
    person: {
      id: leave.requesterId,
      name: personOf.get(leave.requesterId)?.name ?? '',
      initials: personOf.get(leave.requesterId)?.initials ?? '',
    },
    typeKey: leave.typeKey,
    status: leave.status,
    from: leave.from,
    to: leave.to,
    days: leave.days,
  }));

  const calendar = Array.from({ length: days }, (_, index) => {
    const date = shiftDate(from, index);
    const away = approved
      .filter((leave) => leave.from <= date && leave.to >= date)
      .map((leave) => ({
        id: leave.requesterId,
        name: personOf.get(leave.requesterId)?.name ?? '',
      }));
    return { date, away };
  });

  return res.json({
    departmentId: department.id,
    departmentName: department.name,
    from,
    to,
    summary: {
      headcount: people.length,
      people: new Set(approved.map((leave) => leave.requesterId)).size,
      pending: leaves.filter((leave) => leave.status === 'pending').length,
    },
    rows,
    days: calendar,
  });
});
