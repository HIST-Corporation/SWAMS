// @ts-check
/**
 * People module — the employee directory, its filter metadata and the
 * onboarding/offboarding register. Reads only for now: the HR screens this
 * serves are the directory, the filters they offer and the checklist register,
 * and every one of them is org-scoped. The register needs `users.manage`; the
 * directory itself `team.read` (staff have no directory).
 */
import { Router } from 'express';
import { asyncHandler } from '../../common/async-handler.js';
import { prisma } from '../../db/prisma.js';
import { requirePermission } from '../../middleware/auth.js';
import { scopeFor } from '../../middleware/scope.js';
import { randomUUID } from 'node:crypto';
import { AppError, conflict, notFound, unprocessable } from '../../common/errors.js';
import { hashPassword } from '../../common/password.js';
import { nepalToday } from '../../common/time.js';
import { createPasswordToken } from '../auth/service.js';
import { setupLinkUrl, startSetupLinkEmail } from '../../common/email.js';
import { addDays, CHECKLIST_TEMPLATES, CHECKLIST_TYPES } from './checklist-templates.js';

const router = Router();

/** The directory's vocabularies — the same keys the workspace filters on. */
const EMPLOYMENT_TYPES = ['full_time', 'contract', 'probation', 'intern'];
const EMPLOYMENT_STATUSES = ['active', 'on_leave', 'notice', 'former', 'archived'];

/** Where an employment status may go next; `archived` is terminal. */
const STATUS_TRANSITIONS = {
  active: ['on_leave', 'notice', 'former', 'archived'],
  on_leave: ['active', 'notice', 'former'],
  notice: ['former', 'active'],
  former: ['archived', 'active'],
  archived: [],
};

/** Only these leaves need a recorded reason, because they end employment. */
const REASON_STATUSES = ['notice', 'former', 'archived'];

/** Department display names ("HR") become filter keys ("hr"). */
const deptKey = (name) => (name ? name.toLowerCase() : '');

/** An empty query value is "no filter", not an empty-string search. */
const queryText = (value) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/** The employee's own team; a lead with no membership still has one. */
const teamNameOf = (person) =>
  person.memberTeams[0]?.name ?? person.leadingTeams[0]?.name ?? '';

function personInclude(orgId) {
  return {
    department: { select: { name: true } },
    memberTeams: { where: { orgId }, select: { name: true } },
    leadingTeams: { where: { orgId }, select: { name: true } },
  };
}

/** The directory row — summary fields only, never personal or compensation. */
function summaryRow(person) {
  return {
    id: person.id,
    employeeId: person.employeeNo ?? '',
    name: person.name,
    initials: person.initials,
    email: person.email,
    dept: deptKey(person.department?.name),
    team: teamNameOf(person),
    designationKey: person.jobKey,
    site: person.site,
    employmentType: person.employmentType,
    status: person.employmentStatus,
    joinDate: person.joinDate ?? '',
    managerId: person.managerId ?? null,
  };
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const initialsOf = (name) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();
const text = (value) => (typeof value === 'string' ? value.trim() : '');

/** Personal details HR may edit on the profile Personal tab. */
const PERSONAL_KEYS = ['dateOfBirth', 'citizenshipNo', 'panNo', 'emergencyName', 'emergencyPhone'];
const PERSONAL_TEXT_LIMITS = {
  phone: 40,
  address: 200,
  citizenshipNo: 40,
  panNo: 40,
  emergencyName: 120,
  emergencyPhone: 40,
};

function isIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

function personalValue(key, value) {
  const raw = text(value);
  if (key === 'dateOfBirth') {
    if (raw && !isIsoDate(raw)) {
      throw unprocessable('invalid_personal', 'Choose a valid date of birth.');
    }
    return raw || null;
  }
  if (raw.length > PERSONAL_TEXT_LIMITS[key]) {
    throw unprocessable('invalid_personal', 'One of the personal details is too long.');
  }
  return raw || null;
}

/** A department key ("hr") names the department the directory filters on. */
async function departmentByKey(orgId, key) {
  return prisma.department.findFirst({
    where: { orgId, name: { equals: key, mode: 'insensitive' } },
    select: { id: true },
  });
}

/** The next employee number in this org, continuing the HD-nnn series. */
async function nextEmployeeNo(orgId) {
  const rows = await prisma.user.findMany({
    where: { orgId, employeeNo: { startsWith: 'HD-' } },
    select: { employeeNo: true },
  });
  const highest = rows.reduce((max, row) => {
    const n = Number(row.employeeNo?.slice(3));
    return Number.isFinite(n) && n > max ? n : max;
  }, 0);
  return `HD-${String(highest + 1).padStart(3, '0')}`;
}

/**
 * The employee fields a create or edit may write. Values come from the
 * directory's own vocabularies, and a department, team or manager that is not
 * in this org is a validation error rather than a silent null.
 */
async function employeeData(orgId, body, { partial, existingId }) {
  const data = {};
  const given = (key) => body[key] !== undefined;

  if (!partial || given('name')) {
    const name = text(body.name);
    if (name.length < 2) throw unprocessable('name_required', 'Enter the employee name.');
    data.name = name;
    data.initials = initialsOf(name);
  }

  if (!partial || given('email')) {
    const email = text(body.email);
    if (!EMAIL_RE.test(email)) throw unprocessable('email_invalid', 'Enter a valid email address.');
    const taken = await prisma.user.findFirst({
      where: { orgId, email: { equals: email, mode: 'insensitive' }, NOT: { id: existingId ?? '' } },
      select: { id: true },
    });
    if (taken) {
      throw new AppError('email_taken', 'Another employee already uses that email.', {
        httpStatus: 409,
      });
    }
    data.email = email;
  }

  if (!partial || given('dept')) {
    const dept = text(body.dept);
    const department = dept ? await departmentByKey(orgId, dept) : null;
    if (!department) throw unprocessable('dept_required', 'Choose a department.');
    data.departmentId = department.id;
  }

  if (!partial || given('designationKey')) {
    const designation = text(body.designationKey);
    if (!designation) throw unprocessable('designation_required', 'Choose a designation.');
    data.jobKey = designation;
  }

  if (!partial || given('joinDate')) {
    const joinDate = text(body.joinDate);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(joinDate)) {
      throw unprocessable('join_date_required', 'Choose a valid join date.');
    }
    data.joinDate = joinDate;
  }

  if (!partial || given('employmentType')) {
    const employmentType = text(body.employmentType) || 'full_time';
    if (!EMPLOYMENT_TYPES.includes(employmentType)) {
      throw unprocessable('invalid_employment_type', 'Choose a valid employment type.');
    }
    data.employmentType = employmentType;
  }

  // Status is a lifecycle: only a new record sets it here, and an edit goes
  // through POST /people/:id/status so the change is a recorded transition.
  if (!partial && given('status')) {
    const status = text(body.status);
    if (!EMPLOYMENT_STATUSES.includes(status)) {
      throw unprocessable('invalid_status', 'Unknown status.');
    }
    data.employmentStatus = status;
  }

  if (given('site')) {
    const site = text(body.site);
    if (site) data.site = site;
  }

  if (given('managerId')) {
    const managerId = text(body.managerId);
    if (managerId) {
      const manager = await prisma.user.findFirst({
        where: { id: managerId, orgId },
        select: { id: true },
      });
      if (!manager) throw unprocessable('invalid_manager', 'Choose a manager in this organization.');
    }
    data.managerId = managerId || null;
  }

  if (given('team')) {
    const teamName = text(body.team);
    const team = teamName
      ? await prisma.team.findFirst({ where: { orgId, name: teamName }, select: { id: true } })
      : null;
    if (teamName && !team) throw unprocessable('team_not_found', 'Choose a team in this organization.');
    // A relation takes connect on create and set on update.
    if (team) data.memberTeams = partial ? { set: [{ id: team.id }] } : { connect: [{ id: team.id }] };
    else if (partial) data.memberTeams = { set: [] };
  }

  if (!partial || given('phone')) data.phone = personalValue('phone', body.phone);
  if (!partial || given('address')) data.address = personalValue('address', body.address);
  if (body.personal !== undefined) {
    const personal = body.personal;
    if (!personal || typeof personal !== 'object' || Array.isArray(personal)) {
      throw unprocessable('invalid_personal', 'Check the personal details.');
    }
    for (const key of PERSONAL_KEYS) {
      if (!partial || personal[key] !== undefined) {
        data[key] = personalValue(key, personal[key]);
      }
    }
  }

  return data;
}

/**
 * POST /people — add one employee to the directory. The new person has no
 * known password yet: the response carries a one-time setup token, and the
 * employee sets their own password with POST /auth/reset-password. The link
 * also goes to the employee's email; the HR form shows it once as a backup.
 */
async function createPerson(req, res) {
  const { orgId } = req.principal;
  const body = req.body ?? {};
  const data = await employeeData(orgId, body, { partial: false });

  const person = await prisma.user
    .create({
      data: {
        orgId,
        role: 'staff',
        employeeNo: await nextEmployeeNo(orgId),
        passwordHash: await hashPassword(randomUUID()),
        ...data,
      },
      include: personInclude(orgId),
    })
    // Two creates can pass the check above together; the unique index is the
    // answer, and the one that loses gets the same 409 as a repeat attempt.
    .catch((error) => {
      if (error?.code === 'P2002') {
        throw new AppError('email_taken', 'Another employee already uses that email.', {
          httpStatus: 409,
        });
      }
      throw error;
    });
  const setup = await createPasswordToken(person.id, { ttlMs: 7 * 24 * 3_600_000 });
  // The record and the token are saved, so the email does not hold the reply.
  const emailStatus = await startSetupLinkEmail({
    to: person.email,
    name: person.name,
    url: setupLinkUrl(setup.token),
    expiresAt: setup.expiresAt,
  });
  const access = accessFor(req.principal, person);
  return res.status(201).json({
    person: personRecord(person, [], access),
    access,
    setup: {
      token: setup.token,
      expiresAt: setup.expiresAt.toISOString(),
      emailStatus,
    },
  });
}

/**
 * PATCH /people/:id — edit one employee's directory facts. Employment status is
 * not editable here: it moves through POST /people/:id/status.
 */
async function updatePerson(req, res) {
  const { orgId } = req.principal;
  const existing = await prisma.user.findFirst({
    where: { id: req.params.id, orgId },
    select: { id: true },
  });
  if (!existing) throw notFound('That employee record no longer exists.');

  const data = await employeeData(orgId, req.body ?? {}, {
    partial: true,
    existingId: existing.id,
  });
  const person = await prisma.user
    .update({
      where: { id: existing.id },
      data,
      include: personInclude(orgId),
    })
    .catch((error) => {
      if (error?.code === 'P2002') {
        throw new AppError('email_taken', 'Another employee already uses that email.', {
          httpStatus: 409,
        });
      }
      throw error;
    });
  const access = accessFor(req.principal, person);
  const documents = access.canSeeDocuments ? await loadProfileDocuments(orgId, person.id) : [];
  return res.json({
    person: personRecord(person, documents, access),
    access,
  });
}

/**
 * POST /people/:id/setup-link — a fresh one-time password link for an employee
 * whose first link was lost. Older unused links stop working, so only the link
 * sent now can set the password. The new link goes to the employee's email and
 * is also returned once, so HR can pass it on if the email fails.
 */
async function issueSetupLink(req, res) {
  const { orgId } = req.principal;
  const person = await prisma.user.findFirst({
    where: { id: req.params.id, orgId },
    select: { id: true, name: true, email: true },
  });
  if (!person) throw notFound('That employee record no longer exists.');

  await prisma.passwordReset.updateMany({
    where: { userId: person.id, usedAt: null },
    data: { usedAt: new Date() },
  });
  const setup = await createPasswordToken(person.id, { ttlMs: 7 * 24 * 3_600_000 });
  // A slow provider must not wait on the response; the link is safe to show.
  const emailStatus = await startSetupLinkEmail({
    to: person.email,
    name: person.name,
    url: setupLinkUrl(setup.token),
    expiresAt: setup.expiresAt,
  });
  return res.json({
    setup: {
      token: setup.token,
      expiresAt: setup.expiresAt.toISOString(),
      emailStatus,
    },
  });
}

/** GET /people/meta — the choices the directory filters offer. */
async function peopleMeta(req, res) {
  const { orgId } = req.principal;
  const [departments, teams, designations] = await Promise.all([
    prisma.department.findMany({ where: { orgId }, select: { name: true }, orderBy: { name: 'asc' } }),
    prisma.team.findMany({ where: { orgId }, select: { name: true }, orderBy: { name: 'asc' } }),
    prisma.user.findMany({
      where: { orgId, jobKey: { not: '' } },
      distinct: ['jobKey'],
      select: { jobKey: true },
      orderBy: { jobKey: 'asc' },
    }),
  ]);
  return res.json({
    departments: departments.map((dept) => deptKey(dept.name)),
    teams: teams.map((team) => team.name),
    designations: designations.map((row) => row.jobKey),
    employmentTypes: EMPLOYMENT_TYPES,
    statuses: EMPLOYMENT_STATUSES,
  });
}

/** GET /people — the directory, filtered the way the workspace asks. */
async function listPeople(req, res) {
  const { orgId } = req.principal;
  const q = queryText(req.query.q);
  const dept = queryText(req.query.dept);
  const team = queryText(req.query.team);
  const status = queryText(req.query.status);
  const type = queryText(req.query.type);
  const designation = queryText(req.query.designation);

  // "hr" is the department the user is in, not a substring of every name.
  let departmentId;
  if (dept) {
    const department = await prisma.department.findFirst({
      where: { orgId, name: { equals: dept, mode: 'insensitive' } },
      select: { id: true },
    });
    if (!department) return res.json({ rows: [], total: 0 });
    departmentId = department.id;
  }

  const people = await prisma.user.findMany({
    where: {
      orgId,
      ...(departmentId ? { departmentId } : {}),
      ...(status ? { employmentStatus: status } : {}),
      ...(type ? { employmentType: type } : {}),
      ...(designation ? { jobKey: designation } : {}),
      ...(team ? { memberTeams: { some: { orgId, name: team } } } : {}),
      ...(q
        ? {
            OR: [
              { name: { contains: q, mode: 'insensitive' } },
              { email: { contains: q, mode: 'insensitive' } },
              { employeeNo: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    },
    include: personInclude(orgId),
    orderBy: { name: 'asc' },
  });

  const rows = people.map(summaryRow);
  return res.json({ rows, total: rows.length });
}

const has = (principal, permission) => principal.permissions.includes(permission);

/**
 * What this session may read of one record — decided here, so the profile never
 * receives a section it may not print (the mock's `access` block).
 */
function accessFor(principal, person) {
  const isSelf = person.id === principal.userId;
  const canEdit = has(principal, 'users.manage');
  const canSeeOwn = canEdit || isSelf;
  const canSeePay = has(principal, 'payroll.view');
  return {
    canEdit,
    canSeePersonal: canSeeOwn,
    canSeeDocuments: canSeeOwn,
    canSeeCompensation: canSeePay && (isSelf || scopeFor(principal) === 'organization'),
    canSeeAttendance: has(principal, 'attendance.read'),
  };
}

/** Personal details shown on the profile Personal tab. */
function personalRecord(person) {
  return {
    dateOfBirth: person.dateOfBirth ?? null,
    citizenshipNo: person.citizenshipNo ?? '',
    panNo: person.panNo ?? '',
    emergencyName: person.emergencyName ?? '',
    emergencyPhone: person.emergencyPhone ?? '',
  };
}

/**
 * The profile record. Personal fields and documents are included only when the
 * session may read them; history has no storage yet, so it stays empty.
 */
function personRecord(person, documents, access) {
  const { canSeePersonal } = access;
  return {
    ...summaryRow(person),
    phone: canSeePersonal ? (person.phone ?? null) : null,
    address: canSeePersonal ? (person.address ?? null) : null,
    personal: canSeePersonal ? personalRecord(person) : null,
    documents,
    history: [],
  };
}

/** The document fields the profile reads — metadata only, never file bytes. */
const profileDocumentSelect = {
  id: true,
  name: true,
  category: true,
  uploadedAt: true,
  expiresAt: true,
  fileName: true,
  fileMime: true,
  fileSize: true,
};

/** The metadata rows one employee profile lists, newest upload first. */
function loadProfileDocuments(orgId, userId) {
  return prisma.employeeDocument.findMany({
    where: { orgId, userId },
    orderBy: [{ uploadedAt: 'desc' }, { name: 'asc' }],
    select: profileDocumentSelect,
  });
}

/** GET /people/:id — one employee of this org, with what this session may read. */
async function personDetail(req, res) {
  const { orgId } = req.principal;
  const person = await prisma.user.findFirst({
    where: { id: req.params.id, orgId },
    include: personInclude(orgId),
  });
  if (!person) throw notFound('That employee record no longer exists.');
  const access = accessFor(req.principal, person);
  const documents = access.canSeeDocuments ? await loadProfileDocuments(orgId, person.id) : [];
  return res.json({
    person: personRecord(person, documents, access),
    access,
  });
}

/** The register row — metadata only, with the employee it documents. */
function documentRow(doc) {
  return {
    id: doc.id,
    name: doc.name,
    category: doc.category,
    uploadedAt: doc.uploadedAt,
    expiresAt: doc.expiresAt,
    fileName: doc.fileName ?? null,
    fileMime: doc.fileMime ?? null,
    fileSize: doc.fileSize ?? null,
    employee: {
      id: doc.user.id,
      employeeId: doc.user.employeeNo ?? '',
      name: doc.user.name,
    },
  };
}

/** The employee a document belongs to — the register names them inline. */
function documentInclude() {
  return { user: { select: { id: true, name: true, employeeNo: true } } };
}

/**
 * GET /people/documents — the document register: every employee's document
 * metadata, newest upload first, filterable by category. No file bytes exist.
 */
async function listDocuments(req, res) {
  const { orgId } = req.principal;
  const category = queryText(req.query.category);
  const documents = await prisma.employeeDocument.findMany({
    where: { orgId, ...(category ? { category } : {}) },
    include: documentInclude(),
    orderBy: [{ uploadedAt: 'desc' }, { name: 'asc' }],
  });
  const rows = documents.map(documentRow);
  return res.json({ rows, total: rows.length });
}

/**
 * POST /people/:id/documents — record document metadata for one employee. No
 * file bytes exist, so the row is the document the register lists.
 */
async function addDocument(req, res) {
  const { orgId } = req.principal;
  const { name, category, expiresAt } = req.body ?? {};
  if (typeof name !== 'string' || !name.trim()) {
    throw unprocessable('name_required', 'Give the document a name.');
  }
  const expiry = expiresAt || null;
  if (expiry && !/^\d{4}-\d{2}-\d{2}$/.test(expiry)) {
    throw unprocessable('invalid_expires_at', 'Choose a valid expiry date.');
  }

  const person = await prisma.user.findFirst({
    where: { id: req.params.id, orgId },
    select: { id: true },
  });
  if (!person) throw notFound('That employee record no longer exists.');

  const document = await prisma.employeeDocument.create({
    data: {
      orgId,
      userId: person.id,
      name: name.trim(),
      category: typeof category === 'string' && category.trim() ? category.trim() : 'other',
      uploadedAt: nepalToday(),
      expiresAt: expiry,
    },
    include: documentInclude(),
  });
  return res.status(201).json({ document: documentRow(document) });
}

/** The checklist's employee and its items in template order. */
function checklistInclude() {
  return {
    user: { select: { id: true, name: true, employeeNo: true } },
    items: { orderBy: { position: 'asc' } },
  };
}

/** One register row: the checklist, its item counts and the employee it serves. */
function checklistRow(checklist, today) {
  const done = checklist.items.filter((item) => item.done).length;
  const overdue = checklist.items.filter((item) => !item.done && item.dueDate < today).length;
  const total = checklist.items.length;
  return {
    id: checklist.id,
    personId: checklist.userId,
    type: checklist.type,
    startDate: checklist.startDate,
    source: checklist.source,
    status: checklist.status,
    startedAt: checklist.startedAt.toISOString(),
    completedAt: checklist.completedAt ? checklist.completedAt.toISOString() : null,
    items: checklist.items.map((item) => ({
      key: item.key,
      category: item.category,
      owner: item.owner,
      dueDate: item.dueDate,
      done: item.done,
      doneAt: item.doneAt,
      doneBy: item.doneBy,
    })),
    done,
    total,
    outstanding: total - done,
    overdue,
    person: {
      id: checklist.user.id,
      employeeId: checklist.user.employeeNo ?? '',
      name: checklist.user.name,
    },
  };
}

/** GET /people/checklists — the register, open work first and most overdue on top. */
async function listChecklists(req, res) {
  const { orgId } = req.principal;
  const type = queryText(req.query.type);
  const status = queryText(req.query.status);
  const checklists = await prisma.employeeChecklist.findMany({
    where: {
      orgId,
      ...(type ? { type } : {}),
      ...(status && status !== 'all' ? { status } : {}),
    },
    include: checklistInclude(),
  });

  const today = nepalToday();
  const rows = checklists.map((checklist) => checklistRow(checklist, today)).sort((a, b) => {
    if (a.status !== b.status) return a.status === 'in_progress' ? -1 : 1;
    if (b.overdue !== a.overdue) return b.overdue - a.overdue;
    return a.person.name.localeCompare(b.person.name);
  });
  return res.json({ rows, total: rows.length });
}

/**
 * GET /people/:id/checklists — one employee's onboarding and offboarding
 * history, newest start first. The record has to exist in this org, so an id
 * from elsewhere is a 404 rather than an empty list.
 */
async function personChecklists(req, res) {
  const { orgId } = req.principal;
  const person = await prisma.user.findFirst({
    where: { id: req.params.id, orgId },
    select: { id: true },
  });
  if (!person) throw notFound('That employee record no longer exists.');

  const checklists = await prisma.employeeChecklist.findMany({
    where: { orgId, userId: person.id },
    include: checklistInclude(),
    orderBy: { startedAt: 'desc' },
  });
  const rows = checklists.map((checklist) => checklistRow(checklist, nepalToday()));
  return res.json({ rows, total: rows.length });
}

/**
 * PATCH /people/checklists/:checklistId/items/:itemKey — tick or reopen one
 * item. Ticking the last open item closes the checklist, and a closed checklist
 * takes no more edits: reopening it would silently undo that completion.
 */
async function toggleChecklistItem(req, res) {
  const { orgId, userId } = req.principal;
  const { done } = req.body ?? {};
  if (typeof done !== 'boolean') {
    throw unprocessable('done_required', 'Choose whether the item is complete.');
  }

  const today = nepalToday();
  const actor = done
    ? await prisma.user.findUnique({ where: { id: userId }, select: { name: true } })
    : null;

  const updated = await prisma.$transaction(async (tx) => {
    // One tick at a time per checklist. Without the lock, two ticks on the last
    // two items each count the other as outstanding and neither closes it.
    const [locked] = await tx.$queryRaw`
      SELECT id FROM "employee_checklists"
      WHERE id = ${req.params.checklistId} AND "orgId" = ${orgId}
      FOR UPDATE`;
    if (!locked) throw notFound('That checklist no longer exists.');

    const checklist = await tx.employeeChecklist.findUnique({
      where: { id: locked.id },
      include: checklistInclude(),
    });
    if (checklist.status !== 'in_progress') {
      throw new AppError('checklist_closed', 'This checklist is complete or cancelled.', {
        httpStatus: 409,
      });
    }
    const item = checklist.items.find((row) => row.key === req.params.itemKey);
    if (!item) {
      throw new AppError('item_not_found', 'That checklist item no longer exists.', { httpStatus: 404 });
    }
    if (item.done === done) throw unprocessable('no_change', 'That item is already in this state.');

    await tx.employeeChecklistItem.update({
      where: { id: item.id },
      data: { done, doneAt: done ? today : null, doneBy: actor?.name ?? null },
    });
    if (done) {
      const outstanding = await tx.employeeChecklistItem.count({
        where: { checklistId: checklist.id, done: false },
      });
      if (outstanding === 0) {
        await tx.employeeChecklist.update({
          where: { id: checklist.id },
          data: { status: 'complete', completedAt: new Date() },
        });
      }
    }
    return tx.employeeChecklist.findUnique({
      where: { id: checklist.id },
      include: checklistInclude(),
    });
  });
  return res.json({ checklist: checklistRow(updated, today) });
}

/**
 * POST /people/:id/checklists — start an onboarding or offboarding checklist.
 * A lifecycle runs at most once at a time: an in-progress checklist of the same
 * type is a conflict, not a second register. The items come from the template
 * with due dates counted from the start date.
 */
async function startChecklist(req, res) {
  const { orgId } = req.principal;
  const { type, startDate } = req.body ?? {};
  if (!CHECKLIST_TYPES.includes(type)) {
    throw unprocessable('invalid_type', 'Choose an onboarding or offboarding checklist.');
  }
  if (startDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    throw unprocessable('invalid_start_date', 'Choose a valid start date.');
  }

  const person = await prisma.user.findFirst({
    where: { id: req.params.id, orgId },
    select: { id: true },
  });
  if (!person) throw notFound('That employee record no longer exists.');

  const today = nepalToday();
  const start = startDate ?? today;
  const checklist = await prisma.employeeChecklist.create({
    data: {
      orgId,
      userId: person.id,
      type,
      source: 'manual',
      startDate: start,
      items: {
        create: CHECKLIST_TEMPLATES[type].map((item, position) => ({
          key: item.key,
          category: item.category,
          owner: item.owner,
          dueDate: addDays(start, item.dueInDays),
          position,
        })),
      },
    },
    include: checklistInclude(),
  }).catch((error) => {
    // The partial unique index on in-progress rows is the race-free answer, so
    // the request that loses the race gets the same 409 as a repeat attempt.
    if (error?.code === 'P2002') throw conflict('That checklist is already in progress.');
    throw error;
  });
  return res.status(201).json({ checklist: checklistRow(checklist, today) });
}

/**
 * POST /people/:id/status — move one employee between employment statuses.
 * The status and the checklist it drives commit together: notice starts the
 * offboarding checklist (unless one is already open) and coming back to active
 * cancels the one it started.
 */
async function changeStatus(req, res) {
  const { orgId } = req.principal;
  const { status, reason, effectiveDate } = req.body ?? {};
  if (!EMPLOYMENT_STATUSES.includes(status)) {
    throw unprocessable('invalid_status', 'Unknown status.');
  }
  if (REASON_STATUSES.includes(status) && !(typeof reason === 'string' && reason.trim())) {
    throw unprocessable('reason_required', 'A reason is required for this employment change.');
  }
  if (effectiveDate !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)) {
    throw unprocessable('invalid_effective_date', 'Choose a valid effective date.');
  }

  const updated = await prisma.$transaction(async (tx) => {
    // The status and the checklist it drives move together, and the lock makes
    // the next change read the status this one commits rather than the one it
    // saw before.
    const [locked] = await tx.$queryRaw`
      SELECT id, "employmentStatus" FROM "users"
      WHERE id = ${req.params.id} AND "orgId" = ${orgId}
      FOR UPDATE`;
    if (!locked) throw notFound('That employee no longer exists.');

    const previous = locked.employmentStatus;
    if (!(STATUS_TRANSITIONS[previous] ?? []).includes(status)) {
      throw unprocessable(
        'invalid_transition',
        'That status change is not allowed from the current status.',
      );
    }
    await tx.user.update({ where: { id: locked.id }, data: { employmentStatus: status } });

    if (status === 'notice') {
      const active = await tx.employeeChecklist.findFirst({
        where: { orgId, userId: locked.id, type: 'offboarding', status: 'in_progress' },
        select: { id: true },
      });
      if (!active) {
        const start = effectiveDate ?? nepalToday();
        await tx.employeeChecklist.create({
          data: {
            orgId,
            userId: locked.id,
            type: 'offboarding',
            source: 'notice',
            startDate: start,
            items: {
              create: CHECKLIST_TEMPLATES.offboarding.map((item, position) => ({
                key: item.key,
                category: item.category,
                owner: item.owner,
                dueDate: addDays(start, item.dueInDays),
                position,
              })),
            },
          },
        });
      }
    }
    if (status === 'active' && previous === 'notice') {
      await tx.employeeChecklist.updateMany({
        where: { orgId, userId: locked.id, type: 'offboarding', status: 'in_progress' },
        data: { status: 'cancelled' },
      });
    }

    return tx.user.findUnique({ where: { id: locked.id }, include: personInclude(orgId) });
  });

  const access = accessFor(req.principal, updated);
  const documents = await loadProfileDocuments(orgId, updated.id);
  return res.json({
    person: personRecord(updated, documents, access),
    access,
  });
}

router.get('/meta', requirePermission('team.read'), asyncHandler(peopleMeta));
router.get('/checklists', requirePermission('users.manage'), asyncHandler(listChecklists));
router.patch(
  '/checklists/:checklistId/items/:itemKey',
  requirePermission('users.manage'),
  asyncHandler(toggleChecklistItem),
);
router.post('/', requirePermission('users.manage'), asyncHandler(createPerson));
router.get('/documents', requirePermission('users.manage'), asyncHandler(listDocuments));
router.get('/:id/checklists', requirePermission('users.manage'), asyncHandler(personChecklists));
router.post('/:id/status', requirePermission('users.manage'), asyncHandler(changeStatus));
router.post('/:id/documents', requirePermission('users.manage'), asyncHandler(addDocument));
router.post('/:id/checklists', requirePermission('users.manage'), asyncHandler(startChecklist));
router.patch('/:id', requirePermission('users.manage'), asyncHandler(updatePerson));
router.post('/:id/setup-link', requirePermission('users.manage'), asyncHandler(issueSetupLink));
router.get('/:id', requirePermission('team.read'), asyncHandler(personDetail));
router.get('/', requirePermission('team.read'), asyncHandler(listPeople));

export default router;
