// @ts-check

/**
 * People and team contract checks — the directory it filters, the filter
 * metadata it offers, the checklist register and the team roster the session
 * scopes.
 *
 * Run: `npm test` / `npm run test:integration`.
 *
 * These tests target the seeded, isolated test database (DATABASE_URL →
 * postgresql://swams:swams@localhost:5432/swams_test) and force NODE_ENV=test
 * before any src module loads. They read; the one test that starts a checklist
 * deletes it again, so a rerun finds the seed as it was.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

// Must run before src/config/env.js (zod schema) is evaluated.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');

// The app is built once, but never one SuperTest server for two requests:
// supertest 7 shares a server per request factory and closes it once the last
// request settles, and a request created in that close window has no address
// to read. A fresh factory per call gets a fresh server.
const app = buildApp();
const api = {
  get: (path) => request(app).get(path),
  post: (path) => request(app).post(path),
  put: (path) => request(app).put(path),
  patch: (path) => request(app).patch(path),
};

/** Every summary field a directory row carries — the detail adds sections to these. */
const SUMMARY_KEYS = [
  'dept',
  'designationKey',
  'email',
  'employeeId',
  'employmentType',
  'id',
  'initials',
  'joinDate',
  'managerId',
  'name',
  'site',
  'status',
  'team',
];

/** The profile detail keys: summary fields plus the personal section. */
const DETAIL_KEYS = [
  ...SUMMARY_KEYS,
  'address',
  'documents',
  'history',
  'personal',
  'phone',
].sort();

/** One checklist row, whether the register lists it or a profile asks for it. */
const CHECKLIST_KEYS = [
  'completedAt',
  'done',
  'id',
  'items',
  'outstanding',
  'overdue',
  'person',
  'personId',
  'source',
  'startDate',
  'startedAt',
  'status',
  'total',
  'type',
];

const HR = 'sarah@swams.com';
const LEAD = 'anita@swams.com';
const STAFF = 'priya@swams.com';

// One login per account: the auth route is rate limited, and every extra login
// is a request the contract does not need.
const tokens = new Map();
async function tokenFor(email) {
  if (!tokens.has(email)) {
    const res = await api
      .post('/api/v1/auth/login')
      .send({ email, password: 'password' })
      .set('Accept', 'application/json');
    assert.equal(res.status, 200, `login failed for ${email}`);
    tokens.set(email, res.body.accessToken);
  }
  return tokens.get(email);
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

test('people meta: the filter choices the directory offers', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/people/meta').set(auth(token));
  assert.equal(res.status, 200);

  assert.deepEqual(Object.keys(res.body).sort(), [
    'departments',
    'designations',
    'employmentTypes',
    'statuses',
    'teams',
  ]);
  assert.deepEqual(res.body.employmentTypes, ['full_time', 'contract', 'probation', 'intern']);
  assert.deepEqual(res.body.statuses, ['active', 'on_leave', 'notice', 'former', 'archived']);

  // Department display names are keys the filters understand, not "HR".
  assert.ok(res.body.departments.includes('hr'));
  assert.ok(res.body.departments.includes('engineering'));
  for (const key of ['departments', 'teams', 'designations']) {
    assert.deepEqual(res.body[key], [...res.body[key]].sort(), `${key} come sorted`);
  }
});

test('people: a directory row carries summary fields only', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/people?q=priya').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['rows', 'total']);
  assert.equal(res.body.total, 1);

  const [row] = res.body.rows;
  assert.deepEqual(Object.keys(row).sort(), SUMMARY_KEYS);
  assert.equal(row.employeeId, 'HD-006');
  assert.equal(row.name, 'Priya Sharma');
  assert.equal(row.dept, 'engineering');
  assert.equal(row.team, 'Frontend');
  assert.equal(row.employmentType, 'full_time');
  assert.equal(row.status, 'active');
  assert.equal(row.managerId, 'u_anita');
  assert.match(row.joinDate, /^\d{4}-\d{2}-\d{2}$/);
});

test('people: dept, team, status, type and designation filter exact, not fuzzy', async () => {
  const token = await tokenFor(HR);
  const call = (query) => api.get(`/api/v1/people?${query}`).set(auth(token));

  const byDept = await call('dept=engineering');
  assert.equal(byDept.status, 200);
  assert.ok(byDept.body.rows.length > 0);
  assert.ok(byDept.body.rows.every((row) => row.dept === 'engineering'));

  const byTeam = await call('team=Frontend');
  assert.deepEqual(
    byTeam.body.rows.map((row) => row.name).sort(),
    ['Priya Sharma', 'Sunita Rai', 'Tina Nguyen'],
  );

  const onNotice = await call('status=notice');
  assert.deepEqual(
    onNotice.body.rows.map((row) => row.name),
    ['Bibek Karki'],
  );

  const byType = await call('type=contract');
  assert.ok(byType.body.rows.length > 0);
  assert.ok(byType.body.rows.every((row) => row.employmentType === 'contract'));

  const byDesignation = await call('designation=qa');
  assert.deepEqual(
    byDesignation.body.rows.map((row) => row.designationKey),
    ['qa', 'qa'],
  );

  // \"hr\" is a department, never a substring of every address.
  const unknown = await call('dept=nope');
  assert.equal(unknown.status, 200);
  assert.deepEqual(unknown.body, { rows: [], total: 0 });
});

test('people detail: one record, its empty sections and what this session may read', async () => {
  const hr = await api.get('/api/v1/people/u_priya').set(auth(await tokenFor(HR)));
  assert.equal(hr.status, 200);
  assert.deepEqual(Object.keys(hr.body).sort(), ['access', 'person']);

  const { person, access } = hr.body;
  assert.deepEqual(Object.keys(person).sort(), DETAIL_KEYS);
  assert.equal(person.id, 'u_priya');
  assert.equal(person.employeeId, 'HD-006');
  assert.equal(person.dept, 'engineering');
  assert.equal(person.team, 'Frontend');
  assert.equal(person.managerId, 'u_anita');

  // HR reads the personal section; history has no storage yet.
  assert.deepEqual(person.personal, {
    dateOfBirth: null,
    citizenshipNo: '',
    panNo: '',
    emergencyName: '',
    emergencyPhone: '',
  });
  assert.deepEqual(person.history, []);
  assert.deepEqual(person.documents.map((doc) => doc.id), ['doc_3']);
  assert.deepEqual(Object.keys(person.documents[0]).sort(), [
    'category',
    'expiresAt',
    'fileMime',
    'fileName',
    'fileSize',
    'id',
    'name',
    'uploadedAt',
  ]);
  assert.equal(person.documents[0].fileName, null);

  assert.deepEqual(access, {
    canEdit: true,
    canSeePersonal: true,
    canSeeDocuments: true,
    canSeeCompensation: true,
    canSeeAttendance: true,
  });

  const missing = await api.get('/api/v1/people/u_nobody').set(auth(await tokenFor(HR)));
  assert.equal(missing.status, 404);
  assert.equal(missing.body.code, 'not_found');

  // The record is the session's to read or not: no id makes it readable.
  const staff = await api.get('/api/v1/people/u_priya').set(auth(await tokenFor(STAFF)));
  assert.equal(staff.status, 403);

  const leadToken = await tokenFor(LEAD);
  const own = await api.get('/api/v1/people/u_anita').set(auth(leadToken));
  assert.equal(own.status, 200);
  assert.deepEqual(
    [own.body.access.canEdit, own.body.access.canSeePersonal],
    [false, true],
    'a lead may read their own personal section but not edit the record',
  );
  assert.equal(own.body.access.canSeeCompensation, false, 'salary needs org scope, not just self');

  const colleague = await api.get('/api/v1/people/u_priya').set(auth(leadToken));
  assert.equal(colleague.status, 200, 'the directory is org-wide, so the detail is too');
  assert.deepEqual(
    [colleague.body.access.canSeePersonal, colleague.body.access.canSeeDocuments],
    [false, false],
  );
  assert.equal(colleague.body.person.personal, null);
  assert.equal(colleague.body.person.phone, null);
  assert.equal(colleague.body.person.address, null);
});

test('people detail: HR edits Personal tab fields and other sessions do not see them', async () => {
  const hrToken = await tokenFor(HR);
  const fields = [
    'phone',
    'address',
    'dateOfBirth',
    'citizenshipNo',
    'panNo',
    'emergencyName',
    'emergencyPhone',
  ];
  const original = await prisma.user.findUnique({
    where: { id: 'u_tina' },
    select: Object.fromEntries(fields.map((key) => [key, true])),
  });
  try {
    const personal = {
      phone: '+977 98-1111-2222',
      address: 'Baneshwor, Kathmandu',
      dateOfBirth: '1995-04-12',
      citizenshipNo: '27-01-70-12345',
      panNo: '601234567',
      emergencyName: 'Asha Rai',
      emergencyPhone: '+977 98-3333-4444',
    };
    const res = await api
      .patch('/api/v1/people/u_tina')
      .set(auth(hrToken))
      .send({
        phone: personal.phone,
        address: personal.address,
        personal: {
          dateOfBirth: personal.dateOfBirth,
          citizenshipNo: personal.citizenshipNo,
          panNo: personal.panNo,
          emergencyName: personal.emergencyName,
          emergencyPhone: personal.emergencyPhone,
        },
      });
    assert.equal(res.status, 200);
    assert.equal(res.body.person.phone, personal.phone);
    assert.equal(res.body.person.address, personal.address);
    assert.deepEqual(res.body.person.personal, {
      dateOfBirth: personal.dateOfBirth,
      citizenshipNo: personal.citizenshipNo,
      panNo: personal.panNo,
      emergencyName: personal.emergencyName,
      emergencyPhone: personal.emergencyPhone,
    });

    const fresh = await api.get('/api/v1/people/u_tina').set(auth(hrToken));
    assert.equal(fresh.status, 200);
    assert.equal(fresh.body.person.personal.panNo, personal.panNo);
    assert.equal(fresh.body.person.phone, personal.phone);

    // A colleague sees the record but not personal details.
    const colleague = await api.get('/api/v1/people/u_tina').set(auth(await tokenFor(LEAD)));
    assert.equal(colleague.status, 200);
    assert.equal(colleague.body.person.personal, null);
    assert.equal(colleague.body.person.phone, null);
    assert.equal(colleague.body.person.address, null);

    // Staff cannot edit personal details; an invalid date is refused.
    const forbidden = await api
      .patch('/api/v1/people/u_tina')
      .set(auth(await tokenFor(STAFF)))
      .send({ phone: '+977 98-0000-0000' });
    assert.equal(forbidden.status, 403);

    const badDate = await api
      .patch('/api/v1/people/u_tina')
      .set(auth(hrToken))
      .send({ personal: { dateOfBirth: '12-04-1995' } });
    assert.equal(badDate.status, 422);
    assert.equal(badDate.body.code, 'invalid_personal');

    const impossibleDate = await api
      .patch('/api/v1/people/u_tina')
      .set(auth(hrToken))
      .send({ personal: { dateOfBirth: '1995-02-30' } });
    assert.equal(impossibleDate.status, 422);
    assert.equal(impossibleDate.body.code, 'invalid_personal');

    const longPhone = await api
      .patch('/api/v1/people/u_tina')
      .set(auth(hrToken))
      .send({ phone: '9'.repeat(41) });
    assert.equal(longPhone.status, 422);
    assert.equal(longPhone.body.code, 'invalid_personal');

    // Empty values clear the fields and come back in the profile shape.
    const cleared = await api
      .patch('/api/v1/people/u_tina')
      .set(auth(hrToken))
      .send({
        phone: '   ',
        address: '',
        personal: {
          dateOfBirth: '',
          citizenshipNo: ' ',
          panNo: '',
          emergencyName: '',
          emergencyPhone: '',
        },
      });
    assert.equal(cleared.status, 200);
    assert.equal(cleared.body.person.phone, null);
    assert.equal(cleared.body.person.address, null);
    assert.deepEqual(cleared.body.person.personal, {
      dateOfBirth: null,
      citizenshipNo: '',
      panNo: '',
      emergencyName: '',
      emergencyPhone: '',
    });
  } finally {
    await prisma.user.update({ where: { id: 'u_tina' }, data: original });
  }
});

test('people documents: the register lists each employee\'s metadata, newest first', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/people/documents').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['rows', 'total']);
  assert.equal(res.body.total, 4);
  assert.deepEqual(
    res.body.rows.map((row) => row.name),
    ['Probation agreement', 'Employment contract 2023', 'PAN registration', 'Employment contract 2021'],
  );

  for (const row of res.body.rows) {
    assert.deepEqual(Object.keys(row).sort(), [
      'category',
      'employee',
      'expiresAt',
      'fileMime',
      'fileName',
      'fileSize',
      'id',
      'name',
      'uploadedAt',
    ]);
    assert.deepEqual(Object.keys(row.employee).sort(), ['employeeId', 'id', 'name']);
    assert.match(row.uploadedAt, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(row.expiresAt === null || /^\d{4}-\d{2}-\d{2}$/.test(row.expiresAt));
  }

  // The employee is the record's owner, not a second lookup the browser makes.
  assert.deepEqual(res.body.rows[0], {
    id: 'doc_4',
    name: 'Probation agreement',
    category: 'contract',
    uploadedAt: '2026-09-16',
    expiresAt: '2027-03-16',
    fileName: null,
    fileMime: null,
    fileSize: null,
    employee: { id: 'u_sunita', employeeId: 'HD-010', name: 'Sunita Rai' },
  });

  const identity = await api.get('/api/v1/people/documents?category=identity').set(auth(token));
  assert.deepEqual(identity.body.rows.map((row) => row.name), ['PAN registration']);

  const unknown = await api.get('/api/v1/people/documents?category=nope').set(auth(token));
  assert.deepEqual(unknown.body, { rows: [], total: 0 });

  // The register is HR's; the directory permission is not enough.
  const staff = await api.get('/api/v1/people/documents').set(auth(await tokenFor(STAFF)));
  assert.equal(staff.status, 403);
});

test('people: staff have no directory or filter metadata → 403', async () => {
  const token = await tokenFor(STAFF);
  for (const path of ['/api/v1/people', '/api/v1/people/meta']) {
    const res = await api.get(path).set(auth(token));
    assert.equal(res.status, 403, `${path} should be forbidden for staff`);
  }
});

test('people checklists: the register opens on outstanding work with counted items', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/people/checklists').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['rows', 'total']);
  assert.equal(res.body.total, 20, 'one checklist per seeded employee');

  const rows = res.body.rows;
  assert.equal(rows.filter((row) => row.status === 'in_progress').length, 3);
  assert.equal(rows[0].status, 'in_progress', 'open work comes first');

  for (const row of rows) {
    assert.deepEqual(Object.keys(row).sort(), CHECKLIST_KEYS);
    assert.deepEqual(Object.keys(row.person).sort(), ['employeeId', 'id', 'name']);
    assert.equal(row.personId, row.person.id);
    assert.equal(row.total, row.items.length);
    assert.equal(row.done, row.items.filter((item) => item.done).length);
    assert.match(row.startedAt, /^\d{4}-\d{2}-\d{2}T/);
    for (const item of row.items) {
      assert.deepEqual(Object.keys(item).sort(), [
        'category',
        'done',
        'doneAt',
        'doneBy',
        'dueDate',
        'key',
        'owner',
      ]);
      assert.match(item.dueDate, /^\d{4}-\d{2}-\d{2}$/);
    }
  }

  const anisha = rows.find((row) => row.person.name === 'Anisha Gurung');
  assert.equal(anisha.type, 'onboarding');
  assert.deepEqual([anisha.done, anisha.total], [6, 9]);
  const bibek = rows.find((row) => row.person.name === 'Bibek Karki');
  assert.equal(bibek.type, 'offboarding');

  const offboarding = await api
    .get('/api/v1/people/checklists?type=offboarding')
    .set(auth(token));
  assert.equal(offboarding.status, 200);
  assert.deepEqual(
    offboarding.body.rows.map((row) => row.type),
    ['offboarding'],
  );

  // The register is HR's; the directory permission is not enough.
  const staff = await api.get('/api/v1/people/checklists').set(auth(await tokenFor(STAFF)));
  assert.equal(staff.status, 403);
});

test('people checklists: starting one writes the template items and refuses a second', async () => {
  const token = await tokenFor(HR);
  const started = await api
    .post('/api/v1/people/u_priya/checklists')
    .set(auth(token))
    .send({ type: 'offboarding', startDate: '2026-12-07' });
  assert.equal(started.status, 201);

  try {
    const { checklist } = started.body;
    assert.deepEqual(Object.keys(started.body), ['checklist']);
    assert.deepEqual(Object.keys(checklist).sort(), CHECKLIST_KEYS);
    assert.equal(checklist.type, 'offboarding');
    assert.equal(checklist.source, 'manual', 'a started checklist is started by hand');
    assert.equal(checklist.status, 'in_progress');
    assert.equal(checklist.startDate, '2026-12-07');
    assert.equal(checklist.completedAt, null);
    assert.deepEqual([checklist.done, checklist.total, checklist.outstanding], [0, 9, 9]);
    assert.deepEqual(checklist.person, { id: 'u_priya', employeeId: 'HD-006', name: 'Priya Sharma' });

    // Due dates count from the start date, not from today.
    const byKey = Object.fromEntries(checklist.items.map((item) => [item.key, item]));
    assert.deepEqual(Object.keys(byKey).sort(), [
      'accessRevoked',
      'assetReturn',
      'attendanceCleared',
      'exitInterview',
      'finalPayroll',
      'handoverPlan',
      'knowledgeTransfer',
      'leaveSettled',
      'resignationAcknowledged',
    ]);
    assert.equal(byKey.resignationAcknowledged.dueDate, '2026-12-07');
    assert.equal(byKey.assetReturn.dueDate, '2026-12-21');
    assert.ok(checklist.items.every((item) => item.done === false));

    const again = await api
      .post('/api/v1/people/u_priya/checklists')
      .set(auth(token))
      .send({ type: 'offboarding' });
    assert.equal(again.status, 409, 'one lifecycle runs at a time');

    const history = await api.get('/api/v1/people/u_priya/checklists').set(auth(token));
    assert.deepEqual(
      history.body.rows.map((row) => [row.type, row.status]),
      [
        ['offboarding', 'in_progress'],
        ['onboarding', 'complete'],
      ],
      'newest start first',
    );
  } finally {
    // The suite otherwise only reads; this write is undone so a rerun starts clean.
    await prisma.employeeChecklist.deleteMany({ where: { userId: 'u_priya', type: 'offboarding' } });
  }
});

test('people checklists: two simultaneous starts create one checklist', async () => {
  const token = await tokenFor(HR);
  const start = () =>
    api
      .post('/api/v1/people/u_tina/checklists')
      .set(auth(token))
      .send({ type: 'onboarding' });

  try {
    const [first, second] = await Promise.all([start(), start()]);
    assert.deepEqual([first.status, second.status].sort(), [201, 409]);
  } finally {
    await prisma.employeeChecklist.deleteMany({
      where: { userId: 'u_tina', type: 'onboarding', status: 'in_progress' },
    });
  }
});

test('people checklists: ticking the last item closes the checklist', async () => {
  const token = await tokenFor(HR);
  const created = await api
    .post('/api/v1/people/u_james/checklists')
    .set(auth(token))
    .send({ type: 'onboarding', startDate: '2026-12-07' });
  assert.equal(created.status, 201);

  const { id, items } = created.body.checklist;
  const patch = (checklistId, key, body) =>
    api.patch(`/api/v1/people/checklists/${checklistId}/items/${key}`).set(auth(token)).send(body);

  try {
    const first = await patch(id, 'itAccounts', { done: true });
    assert.equal(first.status, 200);
    const ticked = first.body.checklist.items.find((item) => item.key === 'itAccounts');
    assert.equal(ticked.done, true);
    assert.equal(ticked.doneBy, 'Sarah Mitchell', 'the item records who ticked it');
    assert.match(ticked.doneAt, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual([first.body.checklist.done, first.body.checklist.outstanding], [1, 8]);

    const again = await patch(id, 'itAccounts', { done: true });
    assert.equal(again.status, 422, 'the same tick twice changes nothing');
    assert.equal(again.body.code, 'no_change');

    const unknownItem = await patch(id, 'notARealItem', { done: true });
    assert.equal(unknownItem.status, 404);
    assert.equal(unknownItem.body.code, 'item_not_found');

    const missingBody = await patch(id, 'teamIntroduction', {});
    assert.equal(missingBody.status, 422);
    assert.equal(missingBody.body.code, 'done_required');

    const unknownChecklist = await patch('cl_nobody', 'itAccounts', { done: true });
    assert.equal(unknownChecklist.status, 404);

    let last;
    for (const item of items.filter((row) => row.key !== 'itAccounts')) {
      last = await patch(id, item.key, { done: true });
      assert.equal(last.status, 200, `${item.key} should tick`);
    }
    assert.equal(last.body.checklist.status, 'complete', 'the last tick closes the checklist');
    assert.match(last.body.checklist.completedAt, /^\d{4}-\d{2}-\d{2}T/);
    assert.deepEqual([last.body.checklist.done, last.body.checklist.outstanding], [9, 0]);

    const reopened = await patch(id, 'itAccounts', { done: false });
    assert.equal(reopened.status, 409);
    assert.equal(reopened.body.code, 'checklist_closed');

    const staff = await api
      .patch(`/api/v1/people/checklists/${id}/items/seatAndAsset`)
      .set(auth(await tokenFor(STAFF)))
      .send({ done: true });
    assert.equal(staff.status, 403);
  } finally {
    // Undone so the next run starts from the seed: items cascade with the checklist.
    await prisma.employeeChecklist.deleteMany({ where: { id } });
  }
});

test('people checklists: two ticks landing together still close the checklist', async () => {
  const token = await tokenFor(HR);
  const created = await api
    .post('/api/v1/people/u_raj/checklists')
    .set(auth(token))
    .send({ type: 'onboarding' });
  assert.equal(created.status, 201);

  const { id, items } = created.body.checklist;
  const tick = (key) =>
    api.patch(`/api/v1/people/checklists/${id}/items/${key}`).set(auth(token)).send({ done: true });
  const keys = items.map((item) => item.key);

  try {
    for (const key of keys.slice(0, keys.length - 2)) {
      assert.equal((await tick(key)).status, 200);
    }

    // The last two land together: neither may count the other as outstanding.
    const [first, second] = await Promise.all([tick(keys.at(-2)), tick(keys.at(-1))]);
    assert.deepEqual([first.status, second.status], [200, 200]);

    const history = await api.get('/api/v1/people/u_raj/checklists').set(auth(token));
    const row = history.body.rows.find((entry) => entry.id === id);
    assert.equal(row.status, 'complete', 'a fully ticked checklist cannot stay in progress');
    assert.deepEqual([row.done, row.outstanding], [9, 0]);
    assert.match(row.completedAt, /^\d{4}-\d{2}-\d{2}T/);
  } finally {
    await prisma.employeeChecklist.deleteMany({ where: { id } });
  }
});

test('people checklists: starting one validates its type, date and employee', async () => {
  const token = await tokenFor(HR);
  const call = (id, body) => api.post(`/api/v1/people/${id}/checklists`).set(auth(token)).send(body);

  const badType = await call('u_priya', { type: 'sideways' });
  assert.equal(badType.status, 422);
  assert.equal(badType.body.code, 'invalid_type');

  const badDate = await call('u_priya', { type: 'offboarding', startDate: '07-12-2026' });
  assert.equal(badDate.status, 422);
  assert.equal(badDate.body.code, 'invalid_start_date');

  const noPerson = await call('u_nobody', { type: 'offboarding' });
  assert.equal(noPerson.status, 404);

  const staff = await api
    .post('/api/v1/people/u_priya/checklists')
    .set(auth(await tokenFor(STAFF)))
    .send({ type: 'offboarding' });
  assert.equal(staff.status, 403);
});

test('people checklists: one record owns its history', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/people/u_priya/checklists').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['rows', 'total']);
  assert.equal(res.body.total, 1);

  const [row] = res.body.rows;
  assert.deepEqual(Object.keys(row).sort(), CHECKLIST_KEYS);
  assert.deepEqual(row.person, { id: 'u_priya', employeeId: 'HD-006', name: 'Priya Sharma' });
  assert.equal(row.type, 'onboarding');
  assert.equal(row.status, 'complete');
  assert.deepEqual([row.done, row.total, row.outstanding, row.overdue], [9, 9, 0, 0]);

  const sunita = await api.get('/api/v1/people/u_sunita/checklists').set(auth(token));
  assert.equal(sunita.status, 200);
  assert.equal(sunita.body.total, 1);
  assert.equal(sunita.body.rows[0].personId, 'u_sunita');
  assert.deepEqual([sunita.body.rows[0].done, sunita.body.rows[0].total], [4, 9]);

  // An id that is not this org's employee is a 404, not an empty history.
  const missing = await api.get('/api/v1/people/u_nobody/checklists').set(auth(token));
  assert.equal(missing.status, 404);
  assert.equal(missing.body.code, 'not_found');

  // The history sits behind the register's permission, not the directory's.
  const staff = await api
    .get('/api/v1/people/u_priya/checklists')
    .set(auth(await tokenFor(STAFF)));
  assert.equal(staff.status, 403);
});

test('people documents: recording metadata puts the row on the register', async () => {
  const token = await tokenFor(HR);
  const created = await api
    .post('/api/v1/people/u_tina/documents')
    .set(auth(token))
    .send({ name: 'Offer letter 2026', category: 'contract', expiresAt: '2030-12-31' });
  assert.equal(created.status, 201);
  assert.deepEqual(Object.keys(created.body), ['document']);

  try {
    const { document } = created.body;
    assert.deepEqual(Object.keys(document).sort(), [
      'category',
      'employee',
      'expiresAt',
      'fileMime',
      'fileName',
      'fileSize',
      'id',
      'name',
      'uploadedAt',
    ]);
    assert.equal(document.name, 'Offer letter 2026');
    assert.equal(document.category, 'contract');
    assert.equal(document.expiresAt, '2030-12-31');
    assert.match(document.uploadedAt, /^\d{4}-\d{2}-\d{2}$/);
    assert.deepEqual(document.employee, { id: 'u_tina', employeeId: 'HD-009', name: 'Tina Nguyen' });

    // The register reads it back, newest upload first.
    const register = await api.get('/api/v1/people/documents').set(auth(token));
    assert.equal(register.body.total, 5);
    assert.equal(register.body.rows[0].id, document.id);
    assert.equal(register.body.rows[0].name, 'Offer letter 2026');

    const noName = await api
      .post('/api/v1/people/u_tina/documents')
      .set(auth(token))
      .send({ category: 'contract' });
    assert.equal(noName.status, 422);
    assert.equal(noName.body.code, 'name_required');

    const badExpiry = await api
      .post('/api/v1/people/u_tina/documents')
      .set(auth(token))
      .send({ name: 'Bad expiry', expiresAt: '31-12-2030' });
    assert.equal(badExpiry.status, 422);
    assert.equal(badExpiry.body.code, 'invalid_expires_at');

    const missing = await api
      .post('/api/v1/people/u_nobody/documents')
      .set(auth(token))
      .send({ name: 'Orphan' });
    assert.equal(missing.status, 404);

    const staff = await api
      .post('/api/v1/people/u_tina/documents')
      .set(auth(await tokenFor(STAFF)))
      .send({ name: 'Not allowed' });
    assert.equal(staff.status, 403);
  } finally {
    await prisma.employeeDocument.deleteMany({ where: { userId: 'u_tina' } });
  }
});

test('people status: notice starts offboarding and returning to active cancels it', async () => {
  const token = await tokenFor(HR);
  const change = (id, body) => api.post(`/api/v1/people/${id}/status`).set(auth(token)).send(body);

  try {
    const unknownStatus = await change('u_tina', { status: 'freelance' });
    assert.equal(unknownStatus.status, 422);
    assert.equal(unknownStatus.body.code, 'invalid_status');

    const noReason = await change('u_tina', { status: 'notice' });
    assert.equal(noReason.status, 422);
    assert.equal(noReason.body.code, 'reason_required');

    const badDate = await change('u_tina', {
      status: 'on_leave',
      effectiveDate: '07-12-2026',
    });
    assert.equal(badDate.status, 422);
    assert.equal(badDate.body.code, 'invalid_effective_date');

    const missing = await change('u_nobody', { status: 'on_leave' });
    assert.equal(missing.status, 404);

    const staff = await api
      .post('/api/v1/people/u_tina/status')
      .set(auth(await tokenFor(STAFF)))
      .send({ status: 'on_leave' });
    assert.equal(staff.status, 403);

    const notice = await change('u_tina', {
      status: 'notice',
      reason: 'Resignation received.',
      effectiveDate: '2026-12-07',
    });
    assert.equal(notice.status, 200);
    assert.deepEqual(Object.keys(notice.body).sort(), ['access', 'person']);
    assert.deepEqual(Object.keys(notice.body.person).sort(), DETAIL_KEYS);
    assert.equal(notice.body.person.status, 'notice');

    // The lifecycle drives the register: notice opens the offboarding checklist.
    const afterNotice = await api.get('/api/v1/people/u_tina/checklists').set(auth(token));
    const offboarding = afterNotice.body.rows.find((row) => row.type === 'offboarding');
    assert.equal(offboarding.status, 'in_progress');
    assert.equal(offboarding.source, 'notice');
    assert.equal(offboarding.startDate, '2026-12-07', 'the effective date starts the checklist');

    // notice goes to former or back to active, never sideways.
    const sideways = await change('u_tina', { status: 'on_leave' });
    assert.equal(sideways.status, 422);
    assert.equal(sideways.body.code, 'invalid_transition');

    const back = await change('u_tina', { status: 'active' });
    assert.equal(back.status, 200);
    assert.equal(back.body.person.status, 'active');

    const afterReturn = await api.get('/api/v1/people/u_tina/checklists').set(auth(token));
    const cancelled = afterReturn.body.rows.find((row) => row.type === 'offboarding');
    assert.equal(cancelled.status, 'cancelled', 'returning to active cancels what notice started');
  } finally {
    await prisma.user.update({ where: { id: 'u_tina' }, data: { employmentStatus: 'active' } });
    await prisma.employeeChecklist.deleteMany({ where: { userId: 'u_tina', type: 'offboarding' } });
  }
});

test('team: HR reads the whole roster; a lead reads the pod they coordinate', async () => {
  const hr = await api.get('/api/v1/team').set(auth(await tokenFor(HR)));
  assert.equal(hr.status, 200);
  assert.deepEqual(Object.keys(hr.body).sort(), ['rows', 'scope']);
  assert.equal(hr.body.scope, 'organization');
  assert.equal(hr.body.rows.length, 20);
  for (const row of hr.body.rows) {
    assert.deepEqual(Object.keys(row).sort(), [
      'dept',
      'id',
      'initials',
      'name',
      'presence',
      'roleKey',
      'site',
      'status',
      'tasks',
    ]);
    assert.ok(['in', 'late', 'leave', 'out'].includes(row.presence));
    assert.ok(['online', 'offline'].includes(row.status));
    assert.ok(Number.isInteger(row.tasks) && row.tasks >= 0);
  }

  const lead = await api.get('/api/v1/team').set(auth(await tokenFor(LEAD)));
  assert.equal(lead.status, 200);
  assert.equal(lead.body.scope, 'team', 'the scope is the session\'s, not a client filter');
  assert.deepEqual(
    lead.body.rows.map((row) => row.name).sort(),
    ['Anita Thapa', 'Priya Sharma', 'Sunita Rai', 'Tina Nguyen'],
  );

  const staff = await api.get('/api/v1/team').set(auth(await tokenFor(STAFF)));
  assert.equal(staff.status, 403);
});

test('staff record: a file attached to a document request is downloaded by HR after approval', async () => {
  const staffToken = await tokenFor(STAFF);
  const hrToken = await tokenFor(HR);
  const bytes = Buffer.from('%PDF-1.4 staff contract file');

  const created = await api
    .post('/api/v1/people/change-requests')
    .set(auth(staffToken))
    .send({ kind: 'document', payload: { name: 'Contract copy', category: 'contract' } });
  assert.equal(created.status, 201);
  const requestId = created.body.request.id;

  let documentId;
  try {
    const uploaded = await api
      .put(`/api/v1/people/change-requests/${requestId}/file`)
      .set(auth(staffToken))
      .set('Content-Type', 'application/octet-stream')
      .set('X-File-Name', encodeURIComponent('contract copy.pdf'))
      .set('X-File-Type', 'application/pdf')
      .send(bytes);
    assert.equal(uploaded.status, 200);
    assert.equal(uploaded.body.request.fileName, 'contract copy.pdf');
    assert.equal(uploaded.body.request.fileSize, bytes.length);
    assert.equal(uploaded.body.request.fileMime, 'application/pdf');

    // HR can read the pending request's file to review it.
    const pending = await api
      .get(`/api/v1/people/change-requests/${requestId}/file`)
      .set(auth(hrToken));
    assert.equal(pending.status, 200);
    assert.equal(pending.headers['content-type'], 'application/pdf');
    assert.match(pending.headers['content-disposition'], /attachment/);
    assert.deepEqual(pending.body, bytes);

    const approved = await api
      .post(`/api/v1/people/change-requests/${requestId}/decision`)
      .set(auth(hrToken))
      .send({ decision: 'approve' });
    assert.equal(approved.status, 200);

    const record = await api.get('/api/v1/people/me/record').set(auth(staffToken));
    assert.equal(record.status, 200);
    const doc = record.body.documents.find((row) => row.name === 'Contract copy');
    assert.ok(doc, 'the approved document is on the employee record');
    assert.equal(doc.fileName, 'contract copy.pdf');
    assert.equal(doc.fileSize, bytes.length);
    documentId = doc.id;

    // HR downloads the stored file from the employee profile.
    const hrDownload = await api
      .get(`/api/v1/people/u_priya/documents/${documentId}/file`)
      .set(auth(hrToken));
    assert.equal(hrDownload.status, 200);
    assert.deepEqual(hrDownload.body, bytes);

    // The employee can download their own document file.
    const ownDownload = await api
      .get(`/api/v1/people/u_priya/documents/${documentId}/file`)
      .set(auth(staffToken));
    assert.equal(ownDownload.status, 200);

    // Another employee's file is not readable by staff.
    const other = await api
      .get('/api/v1/people/u_sunita/documents/doc_4/file')
      .set(auth(staffToken));
    assert.equal(other.status, 403);
  } finally {
    if (documentId) await prisma.employeeDocument.deleteMany({ where: { id: documentId } });
    await prisma.staffChangeRequest.deleteMany({ where: { id: requestId } });
  }
});

test('staff record: files are refused on non-document requests, invalid types and empty bodies', async () => {
  const staffToken = await tokenFor(STAFF);
  const created = await api
    .post('/api/v1/people/change-requests')
    .set(auth(staffToken))
    .send({ kind: 'document', payload: { name: 'Bad type' } });
  assert.equal(created.status, 201);
  const requestId = created.body.request.id;
  try {
    const badType = await api
      .put(`/api/v1/people/change-requests/${requestId}/file`)
      .set(auth(staffToken))
      .set('Content-Type', 'application/octet-stream')
      .set('X-File-Name', 'tool.exe')
      .set('X-File-Type', 'application/x-msdownload')
      .send(Buffer.from('MZ'));
    assert.equal(badType.status, 422);
    assert.equal(badType.body.code, 'invalid_file_type');

    const empty = await api
      .put(`/api/v1/people/change-requests/${requestId}/file`)
      .set(auth(staffToken))
      .set('Content-Type', 'application/octet-stream')
      .set('X-File-Name', 'empty.pdf')
      .set('X-File-Type', 'application/pdf')
      .send(Buffer.alloc(0));
    assert.equal(empty.status, 422);
    assert.equal(empty.body.code, 'file_required');

    const salary = await api
      .post('/api/v1/people/change-requests')
      .set(auth(staffToken))
      .send({ kind: 'salary', payload: { basic: 75000 } });
    assert.equal(salary.status, 201);
    const wrongKind = await api
      .put(`/api/v1/people/change-requests/${salary.body.request.id}/file`)
      .set(auth(staffToken))
      .set('Content-Type', 'application/octet-stream')
      .set('X-File-Name', 'note.txt')
      .set('X-File-Type', 'text/plain')
      .send(Buffer.from('hello'));
    assert.equal(wrongKind.status, 422);
    assert.equal(wrongKind.body.code, 'invalid_kind');
    await prisma.staffChangeRequest.deleteMany({ where: { id: salary.body.request.id } });
  } finally {
    await prisma.staffChangeRequest.deleteMany({ where: { id: requestId } });
  }
});

test('people documents: HR attaches and replaces a document file and downloads it', async () => {
  const hrToken = await tokenFor(HR);
  const staffToken = await tokenFor(STAFF);
  const created = await api
    .post('/api/v1/people/u_priya/documents')
    .set(auth(hrToken))
    .send({ name: 'HR uploaded file', category: 'identity' });
  assert.equal(created.status, 201);
  const documentId = created.body.document.id;
  const first = Buffer.from('%PDF-1.4 first version');
  const second = Buffer.from('%PDF-1.4 second version with more bytes');
  try {
    const attached = await api
      .put(`/api/v1/people/u_priya/documents/${documentId}/file`)
      .set(auth(hrToken))
      .set('Content-Type', 'application/octet-stream')
      .set('X-File-Name', encodeURIComponent('first scan.pdf'))
      .set('X-File-Type', 'application/pdf')
      .send(first);
    assert.equal(attached.status, 200);
    assert.equal(attached.body.document.fileName, 'first scan.pdf');
    assert.equal(attached.body.document.fileSize, first.length);

    const download = await api
      .get(`/api/v1/people/u_priya/documents/${documentId}/file`)
      .set(auth(hrToken));
    assert.equal(download.status, 200);
    assert.deepEqual(download.body, first);

    const replaced = await api
      .put(`/api/v1/people/u_priya/documents/${documentId}/file`)
      .set(auth(hrToken))
      .set('Content-Type', 'application/octet-stream')
      .set('X-File-Name', encodeURIComponent('second scan.pdf'))
      .set('X-File-Type', 'application/pdf')
      .send(second);
    assert.equal(replaced.status, 200);
    assert.equal(replaced.body.document.fileName, 'second scan.pdf');
    assert.equal(replaced.body.document.fileSize, second.length);

    const replacedDownload = await api
      .get(`/api/v1/people/u_priya/documents/${documentId}/file`)
      .set(auth(hrToken));
    assert.equal(replacedDownload.status, 200);
    assert.deepEqual(replacedDownload.body, second);

    const profile = await api.get('/api/v1/people/u_priya').set(auth(hrToken));
    const row = profile.body.person.documents.find((doc) => doc.id === documentId);
    assert.equal(row.fileName, 'second scan.pdf');

    const forbidden = await api
      .put(`/api/v1/people/u_priya/documents/${documentId}/file`)
      .set(auth(staffToken))
      .set('Content-Type', 'application/octet-stream')
      .set('X-File-Name', 'nope.pdf')
      .set('X-File-Type', 'application/pdf')
      .send(first);
    assert.equal(forbidden.status, 403);

    const badType = await api
      .put(`/api/v1/people/u_priya/documents/${documentId}/file`)
      .set(auth(hrToken))
      .set('Content-Type', 'application/octet-stream')
      .set('X-File-Name', 'tool.exe')
      .set('X-File-Type', 'application/x-msdownload')
      .send(Buffer.from('MZ'));
    assert.equal(badType.status, 422);
    assert.equal(badType.body.code, 'invalid_file_type');
  } finally {
    await prisma.employeeDocument.deleteMany({ where: { id: documentId } });
  }
});
