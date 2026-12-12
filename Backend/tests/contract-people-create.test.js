// @ts-check

/**
 * POST /people contract — a new employee joins the directory with the summary
 * fields, no sign-in password and the access block the profile reads.
 *
 * The test uses a temporary HR user in the spare org (org_annapurna), so the
 * seeded org's directory counts stay as other tests expect.
 *
 * Run: `PORT=4000 node --test tests/contract-people-create.test.js`.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

// Must run before src/config/env.js (zod schema) is evaluated.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');
const { hashPassword } = await import('../src/common/password.js');

const app = buildApp();
const api = {
  get: (path) => request(app).get(path),
  post: (path) => request(app).post(path),
};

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

const ORG = 'org_annapurna';
const DEPT_NAME = 'Test People Create';
const HR = { id: 'u_test_people_create_hr', email: 'people.create.hr@annapurna.test' };
const NEW_EMAIL = 'nabin.test@annapurna.test';

test('people create: a new employee joins the directory with summary fields only', async () => {
  await prisma.user.deleteMany({ where: { email: { in: [HR.email, NEW_EMAIL] } } });
  await prisma.department.deleteMany({ where: { id: 'dept_test_people_create' } });
  const dept = await prisma.department.create({
    data: { id: 'dept_test_people_create', orgId: ORG, name: DEPT_NAME },
  });
  await prisma.user.create({
    data: {
      id: HR.id,
      orgId: ORG,
      email: HR.email,
      passwordHash: await hashPassword('password'),
      name: 'Test HR Create',
      role: 'hr',
      joinDate: '2026-01-01',
    },
  });

  try {
    const login = await api
      .post('/api/v1/auth/login')
      .send({ email: HR.email, password: 'password' });
    assert.equal(login.status, 200, 'the temporary HR user can sign in');
    const hr = { Authorization: `Bearer ${login.body.accessToken}` };

    const body = {
      name: 'Nabin Test',
      email: NEW_EMAIL,
      dept: DEPT_NAME.toLowerCase(),
      designationKey: 'frontend',
      joinDate: '2026-12-01',
      site: 'Pokhara',
      team: '',
    };
    const created = await api
      .post('/api/v1/people')
      .set(hr)
      .set('Accept', 'application/json')
      .send(body);
    assert.equal(created.status, 201);
    assert.deepEqual(Object.keys(created.body).sort(), ['access', 'person', 'setup']);

    const { person, access } = created.body;
    assert.deepEqual(
      Object.keys(person).sort(),
      [...SUMMARY_KEYS, 'documents', 'history', 'personal'].sort(),
    );
    assert.equal(person.name, 'Nabin Test');
    assert.equal(person.initials, 'NT');
    assert.equal(person.email, NEW_EMAIL);
    assert.match(person.employeeId, /^HD-\d{3}$/, 'the number continues the HD-nnn series');
    assert.equal(person.dept, DEPT_NAME.toLowerCase(), 'the key is the filter vocabulary');
    assert.equal(person.designationKey, 'frontend');
    assert.equal(person.joinDate, '2026-12-01');
    assert.equal(person.site, 'Pokhara');
    assert.equal(person.employmentType, 'full_time', 'the default employment type');
    assert.equal(person.status, 'active', 'the default status');
    assert.equal(person.team, '', 'no team named, no membership');
    assert.equal(person.managerId, null);
    assert.equal(person.personal, null);
    assert.deepEqual([person.documents, person.history], [[], []]);

    assert.deepEqual(access, {
      canEdit: true,
      canSeePersonal: true,
      canSeeDocuments: true,
      canSeeCompensation: true,
      canSeeAttendance: true,
    });

    // The setup link lets the new employee choose a password and sign in.
    assert.equal(typeof created.body.setup.token, 'string');
    assert.ok(created.body.setup.token.length >= 32);
    assert.ok(new Date(created.body.setup.expiresAt) > new Date());
    // The link also goes to the employee; the test env uses the log adapter.
    assert.equal(created.body.setup.emailStatus, 'logged');

    const setPassword = await api
      .post('/api/v1/auth/reset-password')
      .send({ token: created.body.setup.token, password: 'new-employee-pass' });
    assert.equal(setPassword.status, 200);
    assert.deepEqual(setPassword.body, { status: 'reset' });

    const signIn = await api
      .post('/api/v1/auth/login')
      .send({ email: NEW_EMAIL, password: 'new-employee-pass' });
    assert.equal(signIn.status, 200, 'the created employee can sign in with the new password');
    assert.equal(signIn.body.session.user.email, NEW_EMAIL);

    // The directory reads the row back, scoped to the new employee's org.
    const listed = await api.get('/api/v1/people?q=nabin.test').set(hr);
    assert.equal(listed.status, 200);
    assert.equal(listed.body.total, 1);
    assert.deepEqual(Object.keys(listed.body.rows[0]).sort(), SUMMARY_KEYS);
    assert.equal(listed.body.rows[0].id, person.id);

    const duplicate = await api.post('/api/v1/people').set(hr).send(body);
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.code, 'email_taken');

    const invalid = async (patch, code) => {
      const res = await api
        .post('/api/v1/people')
        .set(hr)
        .send({ ...body, email: `invalid.${code}@annapurna.test`, ...patch });
      assert.equal(res.status, 422, `${code} should be a validation error`);
      assert.equal(res.body.code, code);
    };
    await invalid({ name: 'A' }, 'name_required');
    await invalid({ email: 'not-an-email' }, 'email_invalid');
    await invalid({ dept: 'nope' }, 'dept_required');
    await invalid({ designationKey: '' }, 'designation_required');
    await invalid({ joinDate: '01-12-2026' }, 'join_date_required');
    await invalid({ employmentType: 'freelance' }, 'invalid_employment_type');
    await invalid({ status: 'freelance' }, 'invalid_status');
    await invalid({ managerId: 'u_nobody' }, 'invalid_manager');
    await invalid({ team: 'No Such Team' }, 'team_not_found');

    const staffLogin = await api
      .post('/api/v1/auth/login')
      .send({ email: 'priya@swams.com', password: 'password' });
    const staff = await api
      .post('/api/v1/people')
      .set({ Authorization: `Bearer ${staffLogin.body.accessToken}` })
      .send(body);
    assert.equal(staff.status, 403, 'the directory permission is not enough to add an employee');
  } finally {
    const created = await prisma.user.findFirst({
      where: { email: NEW_EMAIL },
      select: { id: true },
    });
    if (created) await prisma.passwordReset.deleteMany({ where: { userId: created.id } });
    await prisma.user.deleteMany({ where: { email: NEW_EMAIL } });
    await prisma.user.deleteMany({ where: { id: HR.id } });
    await prisma.department.deleteMany({ where: { id: dept.id } });
  }
});
