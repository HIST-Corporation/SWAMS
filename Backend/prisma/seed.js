// @ts-check
/**
 * Seed — Himal Digital Pvt. Ltd. with the frontend's demo accounts so the
 * web app signs in without changes. Password for every demo account is
 * `password` (matches the login screen's DEMO CREDENTIALS card).
 *
 * Ids are FIXED strings (not cuids) so fixtures across apps agree.
 * Run: pnpm db:seed  (idempotent — upserts on stable keys)
 */
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import argon2 from 'argon2';
import { addDays, CHECKLIST_TEMPLATES } from '../src/modules/people/checklist-templates.js';

const prisma = new PrismaClient();

const ORG_ID = 'org_himal';
const PASSWORD = 'password';

/** Roster mirrors Frontend/apps/web/src/mocks/roster.js exactly (§8.8). */
const ROSTER = [
  { id: 'u_aarav', name: 'Aarav Khadka', email: 'aarav@swams.com', jobKey: 'ceo', jobTitle: 'CEO', dept: 'Executive', site: 'Baneshwor', role: 'owner', staffRole: null },
  { id: 'u_sarah', name: 'Sarah Mitchell', email: 'sarah@swams.com', jobKey: 'hrManager', jobTitle: 'HR Manager', dept: 'HR', site: 'Baneshwor', role: 'hr', staffRole: null },
  { id: 'u_sita', name: 'Sita Shrestha', email: 'sita@swams.com', jobKey: 'hrOfficer', jobTitle: 'HR Officer', dept: 'HR', site: 'Baneshwor', role: 'hr', staffRole: null },
  { id: 'u_ramesh', name: 'Ramesh Adhikari', email: 'ramesh@swams.com', jobKey: 'engineeringManager', jobTitle: 'Engineering Manager', dept: 'Engineering', site: 'Baneshwor', role: 'manager', staffRole: null },
  { id: 'u_anita', name: 'Anita Thapa', email: 'anita@swams.com', jobKey: 'frontendLead', jobTitle: 'Frontend Lead', dept: 'Engineering', site: 'Lalitpur', role: 'team_lead', staffRole: null },
  { id: 'u_priya', name: 'Priya Sharma', email: 'priya@swams.com', jobKey: 'frontend', jobTitle: 'Frontend Engineer', dept: 'Engineering', site: 'Baneshwor', role: 'staff', staffRole: 'fe' },
  { id: 'u_james', name: 'James Wilson', email: 'james@swams.com', jobKey: 'backend', jobTitle: 'Backend Engineer', dept: 'Engineering', site: 'Lalitpur', role: 'staff', staffRole: 'be' },
  { id: 'u_prakash', name: 'Prakash Gurung', email: 'prakash@swams.com', jobKey: 'backend', jobTitle: 'Backend Engineer', dept: 'Engineering', site: 'Pokhara', role: 'staff', staffRole: 'be' },
  { id: 'u_tina', name: 'Tina Nguyen', email: 'tina@swams.com', jobKey: 'qa', jobTitle: 'QA Engineer', dept: 'Engineering', site: 'Baneshwor', role: 'staff', staffRole: 'qa' },
  { id: 'u_sunita', name: 'Sunita Rai', email: 'sunita@swams.com', jobKey: 'qa', jobTitle: 'QA Engineer', dept: 'Engineering', site: 'Baneshwor', role: 'staff', staffRole: 'qa' },
  { id: 'u_raj', name: 'Raj Kumar', email: 'raj@swams.com', jobKey: 'devops', jobTitle: 'DevOps Engineer', dept: 'Engineering', site: 'Pokhara', role: 'staff', staffRole: 'devops' },
  { id: 'u_bibek', name: 'Bibek Karki', email: 'bibek@swams.com', jobKey: 'devops', jobTitle: 'DevOps Engineer', dept: 'Engineering', site: 'Lalitpur', role: 'staff', staffRole: 'devops' },
  { id: 'u_aarati', name: 'Aarati Bhandari', email: 'aarati@swams.com', jobKey: 'design', jobTitle: 'Product Designer', dept: 'Design', site: 'Baneshwor', role: 'staff', staffRole: null },
  { id: 'u_nabin', name: 'Nabin Shrestha', email: 'nabin@swams.com', jobKey: 'marketing', jobTitle: 'Marketing Lead', dept: 'Marketing', site: 'Lalitpur', role: 'staff', staffRole: null },
  { id: 'u_kiran', name: 'Kiran Lama', email: 'kiran@swams.com', jobKey: 'finance', jobTitle: 'Finance Officer', dept: 'Finance', site: 'Baneshwor', role: 'staff', staffRole: null },
  { id: 'u_anisha', name: 'Anisha Gurung', email: 'anisha@swams.com', jobKey: 'support', jobTitle: 'Support Specialist', dept: 'Support', site: 'Pokhara', role: 'staff', staffRole: null },
  { id: 'u_admin', name: 'Admin Demo', email: 'admin@swams.com', jobKey: 'hrManager', jobTitle: 'HR Manager', dept: 'HR', site: 'Baneshwor', role: 'hr', staffRole: null },
  { id: 'u_hrdemo', name: 'HR Demo', email: 'hr@swams.com', jobKey: 'hrManager', jobTitle: 'HR Manager', dept: 'HR', site: 'Baneshwor', role: 'hr', staffRole: null },
  { id: 'u_staffdemo', name: 'Staff Demo', email: 'staff@swams.com', jobKey: 'frontend', jobTitle: 'Frontend Engineer', dept: 'Engineering', site: 'Baneshwor', role: 'staff', staffRole: 'fe' },
  { id: 'u_mfa', name: 'Mingma Demo', email: 'mfa@himaldigital.com.np', jobKey: 'backend', jobTitle: 'Backend Engineer', dept: 'Engineering', site: 'Baneshwor', role: 'staff', staffRole: 'be', mfa: true },
];

const initialsOf = (name) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join('').toUpperCase();

/** Employment facts per roster id (mirrors the people fixture). */
const EMPLOYMENT = {
  u_aarav: { type: 'full_time', status: 'active', joinDate: '2021-01-04', managerId: null },
  u_sarah: { type: 'full_time', status: 'active', joinDate: '2021-03-15', managerId: 'u_aarav' },
  u_sita: { type: 'full_time', status: 'active', joinDate: '2023-06-01', managerId: 'u_sarah' },
  u_ramesh: { type: 'full_time', status: 'active', joinDate: '2021-08-16', managerId: 'u_aarav' },
  u_anita: { type: 'full_time', status: 'active', joinDate: '2022-02-01', managerId: 'u_ramesh' },
  u_priya: { type: 'full_time', status: 'active', joinDate: '2023-07-16', managerId: 'u_anita' },
  u_james: { type: 'full_time', status: 'active', joinDate: '2021-11-01', managerId: 'u_ramesh' },
  u_prakash: { type: 'contract', status: 'active', joinDate: '2024-08-01', managerId: 'u_ramesh' },
  u_tina: { type: 'full_time', status: 'active', joinDate: '2022-09-16', managerId: 'u_ramesh' },
  u_sunita: { type: 'probation', status: 'on_leave', joinDate: '2026-09-16', managerId: 'u_ramesh' },
  u_raj: { type: 'full_time', status: 'active', joinDate: '2021-10-16', managerId: 'u_ramesh' },
  u_bibek: { type: 'full_time', status: 'notice', joinDate: '2024-04-01', managerId: 'u_raj' },
  u_aarati: { type: 'full_time', status: 'active', joinDate: '2022-05-02', managerId: 'u_aarav' },
  u_nabin: { type: 'contract', status: 'active', joinDate: '2023-01-09', managerId: 'u_aarav' },
  u_kiran: { type: 'full_time', status: 'active', joinDate: '2022-12-01', managerId: 'u_aarav' },
  u_anisha: { type: 'intern', status: 'active', joinDate: '2026-07-01', managerId: 'u_sarah' },
};

const DEFAULT_EMPLOYMENT = {
  type: 'full_time',
  status: 'active',
  joinDate: '2022-03-01',
  managerId: null,
};
const employmentFor = (id) => EMPLOYMENT[id] ?? DEFAULT_EMPLOYMENT;

const SITES = [
  { name: 'Baneshwor', lat: 27.6895, lng: 85.3415, radiusM: 150 },
  { name: 'Lalitpur', lat: 27.6588, lng: 85.3247, radiusM: 120 },
  { name: 'Pokhara', lat: 28.2096, lng: 83.9856, radiusM: 200 },
];

const HOLIDAYS = [
  { date: '2026-10-20', title: 'Dashain begins' },
  { date: '2026-10-24', title: 'Vijaya Dashami' },
  { date: '2026-11-09', title: 'Tihar begins' },
  { date: '2026-11-12', title: 'Bhai Tika' },
];

const LANES = [
  { key: 'todo', name: null, wipLimit: 4, position: 0 },
  { key: 'in_progress', name: null, wipLimit: 3, position: 1 },
  { key: 'review', name: null, wipLimit: 3, position: 2 },
  { key: 'revision', name: null, wipLimit: null, position: 3 },
  { key: 'done', name: null, wipLimit: null, position: 4 },
];

/** The register as HR finds it: two joiners mid-paperwork, one employee on notice. */
const CHECKLIST_SEED = {
  u_anisha: {
    type: 'onboarding',
    done: [
      'contractSigned',
      'identityDocuments',
      'payrollDetails',
      'itAccounts',
      'seatAndAsset',
      'policyAcknowledgement',
    ],
  },
  u_sunita: {
    type: 'onboarding',
    done: ['contractSigned', 'identityDocuments', 'itAccounts', 'teamIntroduction'],
  },
  u_bibek: {
    type: 'offboarding',
    startDate: '2026-11-16',
    source: 'notice',
    done: ['resignationAcknowledged', 'handoverPlan'],
  },
};


/** One checklist per employee; tenured onboarding is closed, so the register opens on open work. */
async function seedChecklists(orgId) {
  const actor = 'Sarah Mitchell';
  for (const person of ROSTER) {
    const entry = CHECKLIST_SEED[person.id];
    const type = entry?.type ?? 'onboarding';
    const exists = await prisma.employeeChecklist.findFirst({
      where: { orgId, userId: person.id, type },
    });
    if (exists) continue;
    const startDate = entry?.startDate ?? employmentFor(person.id).joinDate;
    const done = entry?.done ?? CHECKLIST_TEMPLATES[type].map((item) => item.key);
    const items = CHECKLIST_TEMPLATES[type].map((item, position) => {
      const complete = done.includes(item.key);
      return {
        key: item.key,
        category: item.category,
        owner: item.owner,
        dueDate: addDays(startDate, item.dueInDays),
        position,
        done: complete,
        doneAt: complete ? startDate : null,
        doneBy: complete ? actor : null,
      };
    });
    const complete = items.every((item) => item.done);
    await prisma.employeeChecklist.create({
      data: {
        orgId,
        userId: person.id,
        type,
        source: entry?.source ?? 'joined',
        startDate,
        status: complete ? 'complete' : 'in_progress',
        completedAt: complete ? new Date() : null,
        items: { create: items },
      },
    });
  }
}

/** Document metadata only — no file bytes exist. */
const DOCUMENTS = [
  { id: 'doc_1', userId: 'u_sarah', name: 'Employment contract 2021', category: 'contract', uploadedAt: '2021-03-15', expiresAt: null },
  { id: 'doc_2', userId: 'u_sarah', name: 'PAN registration', category: 'identity', uploadedAt: '2021-03-20', expiresAt: '2027-03-20' },
  { id: 'doc_3', userId: 'u_priya', name: 'Employment contract 2023', category: 'contract', uploadedAt: '2023-07-16', expiresAt: null },
  { id: 'doc_4', userId: 'u_sunita', name: 'Probation agreement', category: 'contract', uploadedAt: '2026-09-16', expiresAt: '2027-03-16' },
];

async function seedDocuments(orgId) {
  for (const doc of DOCUMENTS) {
    await prisma.employeeDocument.upsert({
      where: { id: doc.id },
      update: {},
      create: { orgId, ...doc },
    });
  }
}

/** The project portfolio: three projects with their milestones and risks. */
async function seedProjects(orgId, departments) {
  const projects = [
    {
      name: 'Atlas payroll rollout',
      department: 'Engineering',
      leadId: 'u_ramesh',
      status: 'active',
      description: 'Move payroll onto the Atlas service without missing a pay cycle.',
      startDate: '2026-10-01',
      dueDate: '2027-01-15',
      milestones: [
        { title: 'Schema and imports agreed', due: '2026-10-20', status: 'done' },
        { title: 'Parallel run with the old system', due: '2026-12-01', status: 'done' },
        { title: 'Cut over payroll', due: '2027-01-10', status: 'open' },
      ],
      risks: [
        { title: 'Statutory filing format changes in January', severity: 'high', status: 'open' },
        { title: 'Two payroll admins still need training', severity: 'medium', status: 'open' },
      ],
    },
    {
      name: 'Client portal redesign',
      department: 'Engineering',
      leadId: 'u_anita',
      status: 'at_risk',
      description: 'A single portal for invoices, tickets and documents.',
      startDate: '2026-11-02',
      dueDate: '2026-12-20',
      milestones: [
        { title: 'Design review', due: '2026-11-20', status: 'done' },
        { title: 'Portal beta', due: '2026-12-10', status: 'open' },
      ],
      risks: [
        { title: 'Auth migration blocks the beta', severity: 'high', status: 'open' },
      ],
    },
    {
      name: 'Quarterly hiring sprint',
      department: 'HR',
      leadId: 'u_sarah',
      status: 'planning',
      description: 'Fill four engineering seats before the new fiscal quarter.',
      startDate: '2026-12-01',
      dueDate: '2027-02-28',
      milestones: [{ title: 'Role scorecards approved', due: '2026-12-15', status: 'open' }],
      risks: [],
    },
  ];

  for (const spec of projects) {
    const existing = await prisma.project.findFirst({ where: { orgId, name: spec.name } });
    if (existing) continue;
    await prisma.project.create({
      data: {
        orgId,
        name: spec.name,
        description: spec.description,
        status: spec.status,
        leadId: spec.leadId,
        departmentId: departments.get(spec.department) ?? null,
        startDate: spec.startDate,
        dueDate: spec.dueDate,
        milestones: {
          create: spec.milestones.map((milestone, index) => ({
            ...milestone,
            position: index,
            doneAt: milestone.status === 'done' ? new Date() : null,
          })),
        },
        risks: { create: spec.risks },
      },
    });
  }
}

async function main() {
  const passwordHash = await argon2.hash(PASSWORD, { type: argon2.argon2id });

  const org = await prisma.org.upsert({
    where: { id: ORG_ID },
    update: {},
    create: {
      id: ORG_ID,
      name: 'Himal Digital Pvt. Ltd.',
      slug: 'himal-digital',
      timezone: 'Asia/Kathmandu',
      fiscalYearStart: '07-16',
      plan: 'Growth',
      seats: 42,
      status: 'active',
      requiresLocation: true,
      allowOverride: false,
    },
  });

  const deptNames = [...new Set(ROSTER.map((r) => r.dept))];
  const departments = new Map();
  for (const name of deptNames) {
    const existing = await prisma.department.findFirst({ where: { orgId: org.id, name } });
    const dept = existing ?? (await prisma.department.create({ data: { orgId: org.id, name } }));
    departments.set(name, dept.id);
  }

  for (const site of SITES) {
    const existing = await prisma.site.findFirst({ where: { orgId: org.id, name: site.name } });
    if (!existing) await prisma.site.create({ data: { orgId: org.id, ...site } });
  }

  const shift = await prisma.shift.findFirst({ where: { orgId: org.id } });
  if (!shift) {
    await prisma.shift.create({
      data: { orgId: org.id, name: 'General', startTime: '09:00', endTime: '17:30', workdayMinutes: 480 },
    });
  }

  for (const [index, person] of ROSTER.entries()) {
    const employment = employmentFor(person.id);
    const employeeNo = `HD-${String(index + 1).padStart(3, '0')}`;
    const user = await prisma.user.upsert({
      where: { id: person.id },
      update: {
        role: person.role,
        active: true,
        employeeNo,
        employmentType: employment.type,
        employmentStatus: employment.status,
        joinDate: employment.joinDate,
        managerId: employment.managerId,
      },
      create: {
        id: person.id,
        orgId: org.id,
        email: person.email,
        passwordHash,
        name: person.name,
        initials: initialsOf(person.name),
        jobTitle: person.jobTitle,
        jobKey: person.jobKey,
        staffRole: person.staffRole,
        role: person.role,
        departmentId: departments.get(person.dept) ?? null,
        site: person.site,
        employeeNo,
        employmentType: employment.type,
        employmentStatus: employment.status,
        joinDate: employment.joinDate,
        managerId: employment.managerId,
        mfaEnabled: Boolean(person.mfa),
        mfaSecret: person.mfa ? '123456' : null,
      },
    });
    await prisma.userPreferences.upsert({
      where: { userId: user.id },
      update: {},
      create: { userId: user.id, theme: 'system', language: 'en', calendar: 'bs' },
    });
    const entitlements =
      person.role === 'staff'
        ? ['attendance', 'leave', 'tasks']
        : ['attendance', 'leave', 'tasks', 'calendar'];
    for (const key of entitlements) {
      await prisma.userEntitlement.upsert({
        where: { userId_key: { userId: user.id, key } },
        update: {},
        create: { userId: user.id, key },
      });
    }
  }

  // Each department's manager owns its record (Phase 3: Department.managerId).
  const departmentManagers = await prisma.user.findMany({
    where: { orgId: org.id, role: 'manager', departmentId: { not: null } },
    select: { id: true, departmentId: true },
  });
  for (const manager of departmentManagers) {
    await prisma.department.update({
      where: { id: manager.departmentId },
      data: { managerId: manager.id },
    });
  }

  const teams = [
    { name: 'Frontend', leadId: 'u_anita', members: ['u_priya', 'u_tina', 'u_sunita'] },
    { name: 'Backend', leadId: 'u_james', members: ['u_prakash', 'u_ramesh'] },
    { name: 'DevOps', leadId: 'u_raj', members: ['u_bibek'] },
    { name: 'Leadership', leadId: 'u_aarav', members: [] },
    { name: 'People Ops', leadId: 'u_sarah', members: ['u_sita', 'u_anisha'] },
    { name: 'Design', leadId: 'u_aarati', members: [] },
    { name: 'Marketing', leadId: 'u_nabin', members: [] },
    { name: 'Finance', leadId: 'u_kiran', members: [] },
  ];
  for (const team of teams) {
    const existing = await prisma.team.findFirst({ where: { orgId: org.id, name: team.name } });
    const record =
      existing ??
      (await prisma.team.create({
        data: {
          orgId: org.id,
          name: team.name,
          leadId: team.leadId,
          departmentId: departments.get('Engineering') ?? null,
        },
      }));
    for (const memberId of team.members) {
      await prisma.user.update({
        where: { id: memberId },
        data: { memberTeams: { connect: { id: record.id } } },
      });
    }
  }

  await seedChecklists(org.id);
  await seedDocuments(org.id);
  await seedProjects(org.id, departments);

  for (const holiday of HOLIDAYS) {
    const existing = await prisma.holiday.findFirst({
      where: { orgId: org.id, date: holiday.date, title: holiday.title },
    });
    if (!existing) await prisma.holiday.create({ data: { orgId: org.id, ...holiday } });
  }

  for (const lane of LANES) {
    await prisma.taskLane.upsert({
      where: { orgId_key: { orgId: org.id, key: lane.key } },
      update: { wipLimit: lane.wipLimit, position: lane.position },
      create: { orgId: org.id, ...lane },
    });
  }

  const LEAVE_TYPES = [
    { key: 'annual', name: 'Annual leave', entitled: 15 },
    { key: 'sick', name: 'Sick leave', entitled: 10 },
    { key: 'unpaid', name: 'Unpaid leave', entitled: 0 },
    { key: 'special', name: 'Special leave', entitled: 3 },
  ];
  for (const type of LEAVE_TYPES) {
    await prisma.leaveType.upsert({
      where: { orgId_key: { orgId: org.id, key: type.key } },
      update: { entitled: type.entitled },
      create: { orgId: org.id, ...type },
    });
  }
  // Anita's demo balance matches the leave fixture exactly (15/2/1/12).
  await prisma.leaveBalance.upsert({
    where: { orgId_userId_typeKey: { orgId: org.id, userId: 'u_anita', typeKey: 'annual' } },
    update: { entitled: 15, used: 2, pending: 1 },
    create: { orgId: org.id, userId: 'u_anita', typeKey: 'annual', entitled: 15, used: 2, pending: 1 },
  });

  // Demo requests so both sides of the leave queue render on first login.
  const pendingExists = await prisma.leaveRequest.findFirst({
    where: { orgId: org.id, requesterId: 'u_prakash', status: 'pending' },
  });
  if (!pendingExists) {
    await prisma.leaveRequest.create({
      data: {
        orgId: org.id,
        requesterId: 'u_prakash',
        typeKey: 'annual',
        from: '2026-10-27',
        to: '2026-10-29',
        days: 3,
        reason: 'Family function in Chitwan.',
        status: 'pending',
      },
    });
  }
  const anitaPending = await prisma.leaveRequest.findFirst({
    where: { orgId: org.id, requesterId: 'u_anita', status: 'pending' },
  });
  if (!anitaPending) {
    await prisma.leaveRequest.create({
      data: {
        orgId: org.id,
        requesterId: 'u_anita',
        typeKey: 'annual',
        from: '2026-10-20',
        to: '2026-10-22',
        days: 3,
        reason: 'Dashain travel to Pokhara.',
        status: 'pending',
      },
    });
  }

  const sampleTasks = [
    { id: 'tsk_seed_1', title: 'Prepare the monthly payroll export', description: 'Finance needs the CSV before the 15th.', lane: 'todo', priority: 'high', assigneeId: 'u_anita', reviewerId: null, due: null, kind: 'doc', meta: 'payroll' },
    { id: 'tsk_seed_2', title: 'Draft the onboarding checklist for new hires', description: 'Cover laptop, accounts and the first-week plan.', lane: 'todo', priority: 'normal', assigneeId: 'u_sita', reviewerId: null, due: null, kind: 'doc', meta: 'onboarding' },
    { id: 'tsk_seed_3', title: 'Review the punch-policy PR before the 2.4.1 cut', description: '', lane: 'review', priority: 'high', assigneeId: 'u_priya', reviewerId: 'u_anita', due: null, kind: 'review', meta: 'swams-api #412' },
    { id: 'tsk_seed_4', title: 'Regression pass: punch offline queue and retry', description: '', lane: 'in_progress', priority: 'high', assigneeId: 'u_tina', reviewerId: null, due: null, kind: 'test', meta: 'run sheet R2' },
    { id: 'tsk_seed_5', title: 'Rotate the staging database credentials', description: '', lane: 'todo', priority: 'high', assigneeId: 'u_raj', reviewerId: null, due: null, kind: 'ops', meta: 'quarterly rotation' },
    { id: 'tsk_seed_6', title: 'Handbook update — festival holiday list', description: '', lane: 'revision', priority: 'normal', assigneeId: 'u_priya', reviewerId: 'u_anita', due: null, note: 'Legal wants the leave-year wording clarified.', kind: 'doc', meta: 'handbook' },
  ];
  for (const task of sampleTasks) {
    const exists = await prisma.task.findUnique({ where: { id: task.id } });
    if (!exists) await prisma.task.create({ data: { orgId: org.id, ...task } });
  }
  const revisionExists = await prisma.taskRevision.findFirst({
    where: { orgId: org.id, taskId: 'tsk_seed_6' },
  });
  if (!revisionExists) {
    await prisma.taskRevision.create({
      data: {
        orgId: org.id,
        taskId: 'tsk_seed_6',
        taskTitle: 'Handbook update — festival holiday list',
        issue: 'Legal wants the leave-year wording clarified.',
        suggestion: 'Quote the FY start date (07-16) explicitly.',
        severity: 'minor',
        reviewer: 'Anita Thapa',
        date: '2026-10-12',
      },
    });
  }

  const corrExists = await prisma.attendanceCorrection.findFirst({
    where: { orgId: org.id, requesterId: 'u_prakash' },
  });
  if (!corrExists) {
    await prisma.attendanceCorrection.create({
      data: {
        orgId: org.id,
        requesterId: 'u_prakash',
        date: '2026-10-04',
        payload: {
          original: { id: 'punch_seed_1', clockIn: '09:38', clockOut: '16:20', date: '2026-10-04' },
          proposed: { clockIn: '09:02', clockOut: '16:20' },
        },
        reason: 'Bus strike in Pokhara — the punch registered late at the gate.',
        status: 'in_review',
      },
    });
  }

  // ---------- Payroll seed (demo org) ----------
  await seedPayroll();

  const seedNotifications = [
    { userId: 'u_sarah', kind: 'leave', key: 'leaveRequested', params: { name: 'Anita Thapa' }, link: '/leave', read: false, minutesAgo: 35 },
    { userId: 'u_sarah', kind: 'attendance', key: 'correctionNeedsReview', params: {}, link: '/attendance/corrections', read: false, minutesAgo: 95 },
    { userId: 'u_priya', kind: 'meeting', key: 'meetingReminder', params: { title: 'Design sync' }, link: '/meetings', read: false, minutesAgo: 12 },
    { userId: 'u_priya', kind: 'leave', key: 'leaveApproved', params: {}, link: '/leave', read: true, minutesAgo: 1500 },
    { userId: 'u_priya', kind: 'system', key: 'passwordChanged', params: {}, link: null, read: true, minutesAgo: 2900 },
  ];
  for (const n of seedNotifications) {
    const exists = await prisma.notification.findFirst({
      where: { orgId: org.id, userId: n.userId, key: n.key },
    });
    if (!exists) {
      await prisma.notification.create({
        data: {
          orgId: org.id,
          userId: n.userId,
          kind: n.kind,
          key: n.key,
          params: n.params,
          link: n.link,
          audience: 'all',
          read: n.read,
          createdAt: new Date(Date.now() - n.minutesAgo * 60_000),
        },
      });
    }
  }

  // Platform console admins — a SEPARATE realm (contract row 31). The
  // console's demo credentials (admin@swams.com / password) live here; the
  // workforce `admin@swams.com` HR account is a different table entirely.
  const consoleAdmins = [
    { id: 'pa_1', name: 'Aashish Rana', email: 'admin@swams.com', level: 'owner' },
    { id: 'pa_2', name: 'Mingmar Sherpa', email: 'support@swams.com', level: 'support' },
  ];
  for (const admin of consoleAdmins) {
    const existing = await prisma.platformAdmin.findUnique({ where: { id: admin.id } });
    if (!existing) {
      await prisma.platformAdmin.create({ data: { ...admin, passwordHash, lastSeenAt: new Date() } });
    }
  }

  // Extra tenants so the console's org list is not a single row.
  const extraOrgs = [
    { id: 'org_annapurna', name: 'Annapurna Retail Pvt. Ltd.', slug: 'annapurna-retail', plan: 'Growth', seats: 128, status: 'active' },
    { id: 'org_kathmanduCraft', name: 'Kathmandu Craft Cooperative', slug: 'kathmandu-craft', plan: 'Starter', seats: 17, status: 'trial' },
  ];
  for (const extra of extraOrgs) {
    const existing = await prisma.org.findUnique({ where: { id: extra.id } });
    if (!existing) await prisma.org.create({ data: extra });
  }



  console.log(`Seeded ${ROSTER.length} users, ${SITES.length} sites, org "${org.name}".`);
}

/** Payroll seed for the demo org — mirrors the payroll mock fixtures. */
async function seedPayroll() {
  const orgId = ORG_ID;

  const periods = [
    { id: 'pp_2026_08', orgId, label: 'August 2026', start: '2026-08-01', end: '2026-08-31', payDate: '2026-09-07', status: 'closed' },
    { id: 'pp_2026_09', orgId, label: 'September 2026', start: '2026-09-01', end: '2026-09-30', payDate: '2026-10-07', status: 'published' },
    { id: 'pp_2026_10', orgId, label: 'October 2026', start: '2026-10-01', end: '2026-10-31', payDate: '2026-11-07', status: 'open' },
  ];
  for (const p of periods) {
    const exists = await prisma.payPeriod.findUnique({ where: { id: p.id } });
    if (!exists) await prisma.payPeriod.create({ data: p });
  }

  const components = [
    { id: 'c_basic', orgId, code: 'basic', nameKey: 'basic', kind: 'earning', basis: 'fixed', rate: 0 },
    { id: 'c_hra', orgId, code: 'hra', nameKey: 'hra', kind: 'earning', basis: 'fixed', rate: 0 },
    { id: 'c_festival', orgId, code: 'festival', nameKey: 'festival', kind: 'earning', basis: 'fixed', rate: 0 },
    { id: 'c_pf_employee', orgId, code: 'pfEmployee', nameKey: 'pfEmployee', kind: 'deduction', basis: 'fixed', rate: 0 },
    { id: 'c_pf_employer', orgId, code: 'pfEmployer', nameKey: 'pfEmployer', kind: 'employer', basis: 'fixed', rate: 0 },
    { id: 'c_cit', orgId, code: 'cit', nameKey: 'cit', kind: 'deduction', basis: 'fixed', rate: 0 },
    { id: 'c_income_tax', orgId, code: 'incomeTax', nameKey: 'incomeTax', kind: 'deduction', basis: 'fixed', rate: 0 },
  ];
  for (const c of components) {
    const exists = await prisma.payrollComponent.findUnique({ where: { orgId_code: { orgId, code: c.code } } });
    if (!exists) await prisma.payrollComponent.create({ data: c });
  }

  const structure = await prisma.salaryStructure.upsert({
    where: { id: 'st_standard' },
    update: {},
    create: { id: 'st_standard', orgId, name: 'Standard', description: 'Standard salary structure', effectiveFrom: '2026-01-01', componentIds: ['c_basic', 'c_hra', 'c_festival', 'c_pf_employee', 'c_pf_employer', 'c_cit', 'c_income_tax'], sample: true },
  });

  const staff = ['u_priya', 'u_james', 'u_prakash', 'u_tina', 'u_sunita', 'u_raj', 'u_bibek', 'u_aarati', 'u_nabin', 'u_kiran', 'u_anisha'];
  for (const employeeId of staff) {
    const exists = await prisma.compensation.findFirst({ where: { orgId, employeeId } });
    if (!exists) {
      await prisma.compensation.create({ data: { orgId, employeeId, structureId: structure.id, basic: 90000, payGroup: 'monthly', effectiveFrom: '2026-01-01' } });
    }
  }

  const run = await prisma.payrollRun.upsert({
    where: { id: 'run_2026_10' },
    update: {},
    create: { id: 'run_2026_10', orgId, periodId: 'pp_2026_10', stage: 'review', periodStatus: 'open', totals: { gross: 1090000, deductions: 141700, net: 948300, employerContributions: 133000 } },
  });
  // run_exceptions has no natural unique key, so guard each fixture row.
  const exceptions = [
    { employeeId: 'u_prakash', code: 'missing_bank_account', message: 'Bank account number is missing for this employee.' },
    { employeeId: 'u_sunita', code: 'unpaid_absence_unapproved', message: 'Unpaid absence (2 days) needs manager approval before the run advances.' },
  ];
  for (const exception of exceptions) {
    const exists = await prisma.runException.findFirst({
      where: { orgId, runId: run.id, employeeId: exception.employeeId, code: exception.code },
    });
    if (!exists) await prisma.runException.create({ data: { orgId, runId: run.id, ...exception } });
  }

  await prisma.payslip.createMany({
    data: [
      { orgId, employeeId: 'u_priya', periodId: 'pp_2026_09', runId: null, status: 'published', earnings: [{ code: 'basic', amount: 90000 }, { code: 'hra', amount: 20000 }], deductions: [{ code: 'pfEmployee', amount: 10800 }, { code: 'incomeTax', amount: 5000 }], employer: [{ code: 'pfEmployer', amount: 10800 }], gross: 110000, deductionsAmt: 15800, net: 94200, employerContributions: 10800 },
    ],
    skipDuplicates: true,
  });

  await prisma.loan.upsert({
    where: { id: 'loan_1' },
    update: {},
    create: { orgId, employeeId: 'u_prakash', principal: 200000, installment: 10000, outstanding: 160000, nextDue: '2026-11-05', status: 'active' },
  });
  await prisma.reimbursement.upsert({
    where: { id: 'reimb_1' },
    update: {},
    create: { orgId, employeeId: 'u_priya', category: 'medical', amount: 3000, spentOn: '2026-09-10', note: 'Doctor consultation', status: 'pending' },
  });

  await prisma.payrollSetting.upsert({
    where: { orgId },
    update: {},
    create: { orgId, frequency: 'monthly', payDay: 7, fiscalYearStart: '07-16', currency: 'NPR', requireApproval: true, autoLock: true, sample: true },
  });
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());

