// @ts-check

/**
 * POST /people contract — two creates that carry one email both pass the
 * duplicate check, so the unique index decides. The loser gets the same 409
 * `email_taken` as a plain repeat, never a 500.
 *
 * The test uses a temporary HR user in the spare org (org_annapurna), so the
 * seeded org's directory counts stay as other tests expect.
 *
 * Run: `PORT=4000 node --test tests/contract-people-email-race.test.js`.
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
  post: (path) => request(app).post(path),
};

const ORG = 'org_annapurna';
const DEPT_NAME = 'Test People Email Race';
const HR = { id: 'u_test_people_email_hr', email: 'people.email.hr@annapurna.test' };
const NEW_EMAIL = 'race.test@annapurna.test';

test('people create: two creates for one email give one 201 and one 409', async () => {
  await prisma.user.deleteMany({ where: { email: { in: [HR.email, NEW_EMAIL] } } });
  await prisma.department.deleteMany({ where: { id: 'dept_test_people_email_race' } });
  const dept = await prisma.department.create({
    data: { id: 'dept_test_people_email_race', orgId: ORG, name: DEPT_NAME },
  });
  await prisma.user.create({
    data: {
      id: HR.id,
      orgId: ORG,
      email: HR.email,
      passwordHash: await hashPassword('password'),
      name: 'Test HR Email Race',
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
      name: 'Race Test',
      email: NEW_EMAIL,
      dept: DEPT_NAME.toLowerCase(),
      designationKey: 'qa',
      joinDate: '2026-12-05',
    };
    const create = () =>
      api.post('/api/v1/people').set(hr).set('Accept', 'application/json').send(body);

    const [first, second] = await Promise.all([create(), create()]);
    const statuses = [first.status, second.status].sort((a, b) => a - b);
    assert.deepEqual(statuses, [201, 409], 'one create wins, the other is a conflict');

    const loser = first.status === 409 ? first : second;
    assert.equal(loser.body.code, 'email_taken');
    assert.equal(
      await prisma.user.count({ where: { orgId: ORG, email: NEW_EMAIL } }),
      1,
      'only one employee holds the email',
    );
  } finally {
    await prisma.user.deleteMany({ where: { email: { in: ['race.test@annapurna.test'] } } });
    await prisma.user.deleteMany({ where: { id: HR.id } });
    await prisma.department.deleteMany({ where: { id: dept.id } });
  }
});
