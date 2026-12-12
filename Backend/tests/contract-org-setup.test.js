// @ts-check

/**
 * Org setup checks — `POST /org/setup` renames the org and answers
 * `{ org, status }`, as the spec describes. The test uses a temporary user in a
 * spare org, then puts the old name back and deletes the user.
 *
 * Run: `npm test`.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');

const app = buildApp();
const api = (method, path) => request(app)[method](path);

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const TEST_EMAIL = 'org-setup-contract@swams.test';
const NEW_NAME = 'Annapurna Retail (contract test)';

test('an org setup renames the org and returns the spec fields', async () => {
  const org = await prisma.org.findFirst({
    where: { name: 'Annapurna Retail Pvt. Ltd.' },
    select: { id: true, name: true, timezone: true, fiscalYearStart: true },
  });
  assert.ok(org, 'the seed has the spare org');
  const seed = await prisma.user.findFirst({ where: { email: 'priya@swams.com' }, select: { passwordHash: true } });
  assert.ok(seed);
  let userId = null;
  let token = null;

  try {
    const user = await prisma.user.create({
      data: {
        orgId: org.id,
        email: TEST_EMAIL,
        passwordHash: seed.passwordHash,
        name: 'Contract Owner',
        initials: 'CO',
        role: 'owner',
      },
    });
    userId = user.id;

    const login = await api('post', '/api/v1/auth/login').send({ email: TEST_EMAIL, password: 'password' });
    assert.equal(login.status, 200, 'the temporary owner can sign in');
    token = login.body.accessToken;

    const res = await api('post', '/api/v1/org/setup').set(auth(token)).send({ name: NEW_NAME });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ['org', 'status']);
    assert.equal(res.body.status, 'configured');
    assert.deepEqual(Object.keys(res.body.org).sort(), ['fiscalYearStart', 'id', 'name', 'timezone']);
    assert.equal(res.body.org.id, org.id);
    assert.equal(res.body.org.name, NEW_NAME);
    assert.equal(res.body.org.timezone, org.timezone);
    assert.equal(res.body.org.fiscalYearStart, org.fiscalYearStart);

    const stored = await prisma.org.findUnique({ where: { id: org.id } });
    assert.equal(stored.name, NEW_NAME);

    const blank = await api('post', '/api/v1/org/setup').set(auth(token)).send({ name: '' });
    assert.equal(blank.status, 422);
    assert.equal(blank.body.code, 'validation_failed');
  } finally {
    await prisma.org.update({ where: { id: org.id }, data: { name: org.name } });
    if (userId) {
      await prisma.refreshToken.deleteMany({ where: { userId } });
      await prisma.userPreferences.deleteMany({ where: { userId } });
      await prisma.user.deleteMany({ where: { id: userId } });
    }
  }
});

test('an org setup needs a session', async () => {
  const res = await api('post', '/api/v1/org/setup').send({ name: 'Nope' });
  assert.equal(res.status, 401);
});
