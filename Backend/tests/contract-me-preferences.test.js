// @ts-check

/**
 * Preference checks — `PATCH /me/preferences` merges the given keys and returns
 * `{ theme, language, calendar }`, as the spec describes. The finally block puts
 * the starting preferences back.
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

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

test('a preference patch merges and returns the three fields', async () => {
  const token = await tokenFor('priya@swams.com');
  const user = await prisma.user.findFirst({ where: { email: 'priya@swams.com' }, select: { id: true } });
  assert.ok(user);
  const before = await prisma.userPreferences.findUnique({ where: { userId: user.id } });

  try {
    const res = await api('patch', '/api/v1/me/preferences').set(auth(token)).send({ theme: 'dark' });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ['calendar', 'language', 'theme']);
    assert.equal(res.body.theme, 'dark');
    assert.equal(res.body.language, before?.language ?? 'en', 'the other keys stay');
    assert.equal(res.body.calendar, before?.calendar ?? 'bs', 'the other keys stay');

    const me = await api('get', '/api/v1/me').set(auth(token));
    assert.equal(me.status, 200);
    assert.equal(me.body.preferences.theme, 'dark');

    const partial = await api('patch', '/api/v1/me/preferences').set(auth(token)).send({ calendar: 'ad' });
    assert.equal(partial.status, 200);
    assert.equal(partial.body.theme, 'dark', 'an earlier value is kept');
    assert.equal(partial.body.calendar, 'ad');

    const bad = await api('patch', '/api/v1/me/preferences').set(auth(token)).send({ theme: 'blue' });
    assert.equal(bad.status, 422);
    assert.equal(bad.body.code, 'validation_failed');
  } finally {
    if (before) {
      await prisma.userPreferences.update({
        where: { userId: user.id },
        data: { theme: before.theme, language: before.language, calendar: before.calendar },
      });
    } else {
      await prisma.userPreferences.deleteMany({ where: { userId: user.id } });
    }
  }
});

test('a preference patch needs a session', async () => {
  const res = await api('patch', '/api/v1/me/preferences').send({ theme: 'dark' });
  assert.equal(res.status, 401);
});
