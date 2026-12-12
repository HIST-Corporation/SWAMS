// @ts-check

/**
 * POST /auth/reset-password contract — one one-time token sets a password, an
 * unknown, used or expired token is a 400 `invalid_token`, and a short password
 * is a 400 `weak_password` that changes nothing.
 *
 * The user lives in the spare org (org_annapurna), so the seeded org's counts
 * stay as other tests expect.
 *
 * Run: `PORT=4000 node --test tests/contract-auth-reset-password.test.js`.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createHash } from 'node:crypto';
import request from 'supertest';

// Must run before src/config/env.js (zod schema) is evaluated.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');
const { hashPassword } = await import('../src/common/password.js');

const app = buildApp();
const api = { post: (path) => request(app).post(path) };

const ORG = 'org_annapurna';
const USER = { id: 'u_test_reset_password', email: 'reset.password@annapurna.test' };
const validToken = 'valid-reset-token-for-the-test';
const usedToken = 'used-reset-token-for-the-test';
const expiredToken = 'expired-reset-token-for-the-test';
const hash = (token) => createHash('sha256').update(token).digest('hex');

test('auth reset: one token sets a password, then it is spent', async () => {
  await prisma.passwordReset.deleteMany({ where: { userId: USER.id } });
  await prisma.user.deleteMany({ where: { id: USER.id } });
  await prisma.user.create({
    data: {
      id: USER.id,
      orgId: ORG,
      email: USER.email,
      passwordHash: await hashPassword('old-password'),
      name: 'Test Reset Password',
      role: 'staff',
      joinDate: '2026-01-01',
    },
  });
  await prisma.passwordReset.createMany({
    data: [
      { userId: USER.id, tokenHash: hash(validToken), expiresAt: new Date(Date.now() + 60_000) },
      {
        userId: USER.id,
        tokenHash: hash(usedToken),
        expiresAt: new Date(Date.now() + 60_000),
        usedAt: new Date(),
      },
      { userId: USER.id, tokenHash: hash(expiredToken), expiresAt: new Date(Date.now() - 60_000) },
    ],
  });

  const reset = (body) => api.post('/api/v1/auth/reset-password').send(body);
  const signIn = (password) =>
    api.post('/api/v1/auth/login').send({ email: USER.email, password });

  try {
    const unknown = await reset({ token: 'not-a-real-token', password: 'new-password' });
    assert.equal(unknown.status, 400);
    assert.equal(unknown.body.code, 'invalid_token');

    const used = await reset({ token: usedToken, password: 'new-password' });
    assert.equal(used.status, 400);
    assert.equal(used.body.code, 'invalid_token');

    const expired = await reset({ token: expiredToken, password: 'new-password' });
    assert.equal(expired.status, 400);
    assert.equal(expired.body.code, 'invalid_token');

    const weak = await reset({ token: validToken, password: 'short' });
    assert.equal(weak.status, 400);
    assert.equal(weak.body.code, 'weak_password');
    assert.equal((await signIn('old-password')).status, 200, 'a weak attempt changes nothing');

    const done = await reset({ token: validToken, password: 'new-password' });
    assert.equal(done.status, 200);
    assert.deepEqual(done.body, { status: 'reset' });

    assert.equal((await signIn('new-password')).status, 200, 'the new password signs in');
    assert.notEqual((await signIn('old-password')).status, 200, 'the old password no longer works');

    const again = await reset({ token: validToken, password: 'another-password' });
    assert.equal(again.status, 400);
    assert.equal(again.body.code, 'invalid_token', 'the token is spent after one use');
  } finally {
    await prisma.passwordReset.deleteMany({ where: { userId: USER.id } });
    await prisma.user.deleteMany({ where: { id: USER.id } });
  }
});
