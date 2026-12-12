// @ts-check

/**
 * PATCH /people/{id} contract — an edit changes the directory facts and leaves
 * the employee number and employment status alone; status moves through
 * POST /people/{id}/status.
 *
 * The test uses a temporary HR user and employee in the spare org
 * (org_annapurna), so the seeded org's directory counts stay as other tests
 * expect.
 *
 * Run: `PORT=4000 node --test tests/contract-people-update.test.js`.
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
  patch: (path) => request(app).patch(path),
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
const DEPT_NAME = 'Test People Update';
const HR = { id: 'u_test_people_update_hr', email: 'people.update.hr@annapurna.test' };
const PERSON = { id: 'u_test_people_update', email: 'old.name@annapurna.test' };
const NEW_EMAIL = 'new.name@annapurna.test';

test('people update: an edit changes the directory facts, not the employee number or status', async () => {
  await prisma.user.deleteMany({ where: { id: { in: [PERSON.id, HR.id] } } });
  await prisma.department.deleteMany({ where: { id: 'dept_test_people_update' } });
  const dept = await prisma.department.create({
    data: { id: 'dept_test_people_update', orgId: ORG, name: DEPT_NAME },
  });
  await prisma.user.create({
    data: {
      id: HR.id,
      orgId: ORG,
      email: HR.email,
      passwordHash: await hashPassword('password'),
      name: 'Test HR Update',
      role: 'hr',
      joinDate: '2026-01-01',
    },
  });
  await prisma.user.create({
    data: {
      id: PERSON.id,
      orgId: ORG,
      email: PERSON.email,
      passwordHash: await hashPassword('password'),
      name: 'Old Name',
      initials: 'ON',
      role: 'staff',
      employeeNo: 'HD-900',
      jobKey: 'qa',
      departmentId: dept.id,
      joinDate: '2025-01-01',
      site: 'Baneshwor',
    },
  });

  try {
    const login = await api
      .post('/api/v1/auth/login')
      .send({ email: HR.email, password: 'password' });
    assert.equal(login.status, 200, 'the temporary HR user can sign in');
    const hr = { Authorization: `Bearer ${login.body.accessToken}` };

    const updated = await api
      .patch(`/api/v1/people/${PERSON.id}`)
      .set(hr)
      .set('Accept', 'application/json')
      .send({
        name: 'New Name',
        email: NEW_EMAIL,
        designationKey: 'frontend',
        joinDate: '2025-02-01',
        site: 'Pokhara',
        employmentType: 'contract',
        managerId: HR.id,
        team: '',
        status: 'notice',
      });
    assert.equal(updated.status, 200);
    assert.deepEqual(Object.keys(updated.body).sort(), ['access', 'person']);

    const { person, access } = updated.body;
    assert.deepEqual(
      Object.keys(person).sort(),
      [...SUMMARY_KEYS, 'documents', 'history', 'personal'].sort(),
    );
    assert.equal(person.id, PERSON.id);
    assert.equal(person.name, 'New Name');
    assert.equal(person.initials, 'NN');
    assert.equal(person.email, NEW_EMAIL);
    assert.equal(person.designationKey, 'frontend');
    assert.equal(person.joinDate, '2025-02-01');
    assert.equal(person.site, 'Pokhara');
    assert.equal(person.employmentType, 'contract');
    assert.equal(person.managerId, HR.id);
    assert.equal(person.dept, DEPT_NAME.toLowerCase(), 'the department did not change');
    assert.equal(person.employeeId, 'HD-900', 'the employee number is not editable');
    assert.equal(person.status, 'active', 'status moves through /people/{id}/status');
    assert.equal(access.canEdit, true);

    // The profile reads the same record back.
    const detail = await api.get(`/api/v1/people/${PERSON.id}`).set(hr);
    assert.equal(detail.status, 200);
    assert.equal(detail.body.person.name, 'New Name');
    assert.equal(detail.body.person.status, 'active');

    const duplicate = await api
      .patch(`/api/v1/people/${PERSON.id}`)
      .set(hr)
      .send({ email: HR.email });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.code, 'email_taken');

    const invalid = async (patch, code) => {
      const res = await api.patch(`/api/v1/people/${PERSON.id}`).set(hr).send(patch);
      assert.equal(res.status, 422, `${code} should be a validation error`);
      assert.equal(res.body.code, code);
    };
    await invalid({ name: 'N' }, 'name_required');
    await invalid({ email: 'not-an-email' }, 'email_invalid');
    await invalid({ dept: 'nope' }, 'dept_required');
    await invalid({ designationKey: '' }, 'designation_required');
    await invalid({ joinDate: '01-02-2025' }, 'join_date_required');
    await invalid({ employmentType: 'freelance' }, 'invalid_employment_type');
    await invalid({ managerId: 'u_nobody' }, 'invalid_manager');
    await invalid({ team: 'No Such Team' }, 'team_not_found');

    const missing = await api.patch('/api/v1/people/u_nobody').set(hr).send({ name: 'New Name' });
    assert.equal(missing.status, 404);

    const staffLogin = await api
      .post('/api/v1/auth/login')
      .send({ email: 'priya@swams.com', password: 'password' });
    const staff = await api
      .patch(`/api/v1/people/${PERSON.id}`)
      .set({ Authorization: `Bearer ${staffLogin.body.accessToken}` })
      .send({ name: 'Not Allowed' });
    assert.equal(staff.status, 403, 'the directory permission is not enough to edit an employee');
  } finally {
    await prisma.user.deleteMany({ where: { id: { in: [PERSON.id, HR.id] } } });
    await prisma.department.deleteMany({ where: { id: dept.id } });
  }
});
