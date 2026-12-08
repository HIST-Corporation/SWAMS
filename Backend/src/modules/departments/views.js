// @ts-check
/**
 * Department attendance, leave coverage and roster — read-only views over the
 * attendance, leave and shift tables the existing screens already own. Nothing
 * here writes: punches and decisions stay on their own routes, so a manager
 * cannot reach a wider write through a department lens.
 */
import { asyncHandler } from '../../common/async-handler.js';
import { prisma } from '../../db/prisma.js';
import { unprocessable } from '../../common/errors.js';
import { nepalToday } from '../../common/time.js';
import { parseWorkdays, weekdayKey } from '../../common/workweek.js';
import { assertDepartmentScope, findDepartment } from './scope.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 60;
const ROSTER_DAYS = 7;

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

/** A query date, refused when it is not a calendar date. */
function dateParam(value, fallback) {
  const date = typeof value === 'string' ? value : fallback;
  if (!DATE_RE.test(date)) {
    throw unprocessable('invalid_date', 'The date is a calendar date (YYYY-MM-DD).');
  }
  return date;
}

/** The department's active people, the only rows these views may return. */
function peopleOf(orgId, departmentId) {
  return prisma.user.findMany({
    where: { orgId, departmentId, active: true },
    select: { id: true, name: true, site: true },
    orderBy: { name: 'asc' },
  });
}

/** The org's shift row, or null when none is configured. */
function shiftOf(orgId) {
  return prisma.shift.findFirst({ where: { orgId }, orderBy: { createdAt: 'asc' } });
}

/** The shift as screens print it, with the general window as the fallback. */
function shiftWindow(shift) {
  return shift
    ? {
        name: shift.name,
        startTime: shift.startTime,
        endTime: shift.endTime,
        workdayMinutes: shift.workdayMinutes,
      }
    : { name: 'General', startTime: '09:00', endTime: '17:30', workdayMinutes: 480 };
}

/** GET /departments/:id/attendance?date= — the register for one day. */
export const departmentAttendance = asyncHandler(async (req, res) => {
  assertDepartmentScope(req.principal, req.params.id);
  const { orgId } = req.principal;
  const date = dateParam(req.query.date, nepalToday());

  const department = await findDepartment(req.params.id, orgId);
  const people = await peopleOf(orgId, department.id);
  const ids = people.map((person) => person.id);
  const [sessions, leaves, shift] = await Promise.all([
    prisma.attendanceSession.findMany({
      where: { orgId, date, userId: { in: ids } },
      select: { userId: true, clockIn: true, clockOut: true, workedMinutes: true, status: true },
    }),
    prisma.leaveRequest.findMany({
      where: { orgId, status: 'approved', from: { lte: date }, to: { gte: date }, requesterId: { in: ids } },
      select: { requesterId: true },
    }),
    shiftOf(orgId),
  ]);

  const sessionOf = new Map(sessions.map((session) => [session.userId, session]));
  const onLeave = new Set(leaves.map((leave) => leave.requesterId));
  const summary = { headcount: people.length, in: 0, late: 0, leave: 0, absent: 0 };

  const rows = people.map((person) => {
    const session = sessionOf.get(person.id);
    let status = 'absent';
    if (onLeave.has(person.id)) status = 'leave';
    else if (session?.clockIn) status = session.status === 'late' ? 'late' : 'in';
    summary[status] += 1;
    return {
      id: person.id,
      name: person.name,
      site: person.site,
      status,
      clockIn: clockText(session?.clockIn),
      clockOut: clockText(session?.clockOut),
      workedMinutes: session?.workedMinutes ?? null,
    };
  });

  return res.json({ departmentId: department.id, date, shift: shiftWindow(shift), summary, rows });
});

/** GET /departments/:id/coverage?from=&days= — who is away, date by date. */
export const departmentCoverage = asyncHandler(async (req, res) => {
  assertDepartmentScope(req.principal, req.params.id);
  const { orgId } = req.principal;
  const from = dateParam(req.query.from, nepalToday());
  const requested = Number(req.query.days ?? 14);
  const days = Number.isInteger(requested) ? Math.min(Math.max(requested, 1), MAX_DAYS) : 14;
  const to = shiftDate(from, days - 1);

  const department = await findDepartment(req.params.id, orgId);
  const people = await peopleOf(orgId, department.id);
  const nameOf = new Map(people.map((person) => [person.id, person.name]));
  const leaves = await prisma.leaveRequest.findMany({
    where: {
      orgId,
      status: { in: ['approved', 'pending'] },
      from: { lte: to },
      to: { gte: from },
      requesterId: { in: [...nameOf.keys()] },
    },
    select: { id: true, requesterId: true, typeKey: true, from: true, to: true, status: true },
    orderBy: [{ from: 'asc' }, { requesterId: 'asc' }],
  });

  const approved = leaves.filter((leave) => leave.status === 'approved');
  const rows = leaves.map((leave) => ({
    id: leave.id,
    person: { id: leave.requesterId, name: nameOf.get(leave.requesterId) ?? '' },
    typeKey: leave.typeKey,
    status: leave.status,
    from: leave.from,
    to: leave.to,
  }));

  const calendar = Array.from({ length: days }, (_, index) => {
    const date = shiftDate(from, index);
    return {
      date,
      away: approved
        .filter((leave) => leave.from <= date && leave.to >= date)
        .map((leave) => ({ id: leave.requesterId, name: nameOf.get(leave.requesterId) ?? '' })),
    };
  });

  return res.json({ departmentId: department.id, departmentName: department.name, from, to, rows, days: calendar });
});

/** GET /departments/:id/schedule?from= — the roster for the week ahead. */
export const departmentSchedule = asyncHandler(async (req, res) => {
  assertDepartmentScope(req.principal, req.params.id);
  const { orgId } = req.principal;
  const from = dateParam(req.query.from, nepalToday());
  const to = shiftDate(from, ROSTER_DAYS - 1);

  const department = await findDepartment(req.params.id, orgId);
  const people = await peopleOf(orgId, department.id);
  const [leaves, shift] = await Promise.all([
    prisma.leaveRequest.findMany({
      where: {
        orgId,
        status: 'approved',
        from: { lte: to },
        to: { gte: from },
        requesterId: { in: people.map((person) => person.id) },
      },
      select: { requesterId: true, from: true, to: true },
    }),
    shiftOf(orgId),
  ]);

  const workdays = parseWorkdays(shift?.workdays);
  const rows = people.map((person) => ({
    id: person.id,
    name: person.name,
    site: person.site,
    days: Array.from({ length: ROSTER_DAYS }, (_, index) => {
      const date = shiftDate(from, index);
      const away = leaves.some(
        (leave) => leave.requesterId === person.id && leave.from <= date && leave.to >= date,
      );
      if (away) return { date, status: 'leave' };
      return { date, status: workdays.includes(weekdayKey(date)) ? 'scheduled' : 'off' };
    }),
  }));

  return res.json({
    departmentId: department.id,
    departmentName: department.name,
    from,
    to,
    shift: shiftWindow(shift),
    rows,
  });
});
