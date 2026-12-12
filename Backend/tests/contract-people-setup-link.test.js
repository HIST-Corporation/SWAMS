// @ts-check

/**
 * POST /people/{id}/setup-link contract — a fresh one-time link for an
 * employee whose first link was lost. The older unused link stops working, so
 * only the link HR hands over now can set the password.
 *
 * The test uses a temporary HR user in the spare org (org_annapurna), so the
 * seeded org's directory counts stay as other tests expect.
 *
 * Run: `PORT=4000 node --test tests/contract-people-setup-link.test.js`.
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
const HR = { id: 'u_test_setup_link_hr', email: 'setup.link.hr@annapurna.test' };
const PERSON = { id: 'u_test_setup_link_person', email: 'setup.link.person@annapurna.test' };

test('people setup link: a new link replaces the old one and sets the password', async () => {
  await prisma.passwordReset.deleteMany({ where: { userId: { in: [HR.id, PERSON.id] } } });
  await prisma.user.deleteMany({ where: { id: { in: [HR.id, PERSON.id] } } });
  await prisma.user.create({
    data: {
      id: HR.id,
      orgId: ORG,
      email: HR.email,
      passwordHash: await hashPassword('password'),
      name: 'Test HR Setup Link',
      role: 'hr',
      joinDate: '2026-01-01',
    },
  });
  await prisma.user.create({
    data: {
      id: PERSON.id,
      orgId: ORG,
      email: PERSON.email,
      passwordHash: await hashPassword('no-known-password'),
      name: 'Test Setup Link Person',
      role: 'staff',
      joinDate: '2026-12-01',
    },
  });

  try {
    const login = await api
      .post('/api/v1/auth/login')
      .send({ email: HR.email, password: 'password' });
    assert.equal(login.status, 200, 'the temporary HR user can sign in');
    const hr = { Authorization: `Bearer ${login.body.accessToken}` };

    const issue = () => api.post(`/api/v1/people/${PERSON.id}/setup-link`).set(hr);

    const first = await issue();
    assert.equal(first.status, 200);
    assert.deepEqual(Object.keys(first.body), ['setup']);
    assert.deepEqual(Object.keys(first.body.setup).sort(), ['emailStatus', 'expiresAt', 'token']);
    // The dev/test log adapter prints the email instead of sending it.
    assert.equal(first.body.setup.emailStatus, 'logged');
    assert.equal(typeof first.body.setup.token, 'string');
    assert.ok(first.body.setup.token.length >= 32);
    assert.ok(new Date(first.body.setup.expiresAt) > new Date());

    const second = await issue();
    assert.equal(second.status, 200);
    assert.notEqual(second.body.setup.token, first.body.setup.token, 'each issue is a new token');

    const reset = (token) =>
      api.post('/api/v1/auth/reset-password').send({ token, password: 'setup-link-pass' });

    const stale = await reset(first.body.setup.token);
    assert.equal(stale.status, 400);
    assert.equal(stale.body.code, 'invalid_token', 'the older link stopped working');

    const fresh = await reset(second.body.setup.token);
    assert.equal(fresh.status, 200);
    assert.deepEqual(fresh.body, { status: 'reset' });

    const signIn = await api
      .post('/api/v1/auth/login')
      .send({ email: PERSON.email, password: 'setup-link-pass' });
    assert.equal(signIn.status, 200, 'the employee signs in with the password they set');
    assert.equal(signIn.body.session.user.email, PERSON.email);

    const missing = await api.post('/api/v1/people/u_nobody/setup-link').set(hr);
    assert.equal(missing.status, 404);

    const staffLogin = await api
      .post('/api/v1/auth/login')
      .send({ email: 'priya@swams.com', password: 'password' });
    const staff = await api
      .post(`/api/v1/people/${PERSON.id}/setup-link`)
      .set({ Authorization: `Bearer ${staffLogin.body.accessToken}` });
    assert.equal(staff.status, 403, 'the directory permission is not enough to issue a link');
  } finally {
    await prisma.passwordReset.deleteMany({ where: { userId: { in: [HR.id, PERSON.id] } } });
    await prisma.user.deleteMany({ where: { id: { in: [HR.id, PERSON.id] } } });
  }
});
