// @ts-check

/**
 * Session profile checks — `GET /me` returns `{ user, principal, entitlements,
 * preferences, org }`, as the spec describes. The test only reads.
 *
 * Run: `npm test`.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');

const app = buildApp();
const api = (method, path) => request(app)[method](path);

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

test('the session profile has the fields the spec describes', async () => {
  const token = await tokenFor('priya@swams.com');

  const res = await api('get', '/api/v1/me').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['entitlements', 'org', 'preferences', 'principal', 'user']);

  const { user, principal, entitlements, preferences, org } = res.body;
  assert.deepEqual(Object.keys(user).sort(), ['email', 'id', 'initials', 'jobKey', 'locale', 'name', 'staffRole']);
  assert.equal(user.id, principal.id);
  assert.equal(user.email, 'priya@swams.com');
  assert.equal(typeof user.name, 'string');
  assert.equal(typeof user.initials, 'string');
  assert.equal(typeof user.locale, 'string');
  assert.equal(typeof user.jobKey, 'string');
  assert.equal(typeof user.staffRole, 'string');

  assert.deepEqual(Object.keys(principal).sort(), ['id', 'role']);
  assert.equal(principal.role, 'staff');
  assert.deepEqual(entitlements, ['attendance', 'leave', 'tasks']);

  assert.deepEqual(Object.keys(preferences).sort(), ['calendar', 'language', 'theme']);
  assert.equal(typeof preferences.language, 'string');
  assert.ok(['system', 'light', 'dark'].includes(preferences.theme));
  assert.ok(['bs', 'ad'].includes(preferences.calendar));

  assert.deepEqual(Object.keys(org).sort(), ['id', 'name']);
  assert.equal(typeof org.id, 'string');
  assert.equal(typeof org.name, 'string');
});

test('an HR session gets the calendar entitlement and no staff role', async () => {
  const token = await tokenFor('sarah@swams.com');

  const res = await api('get', '/api/v1/me').set(auth(token));
  assert.equal(res.status, 200);
  assert.equal(res.body.principal.role, 'hr');
  assert.deepEqual([...res.body.entitlements], ['attendance', 'leave', 'tasks', 'calendar']);
  assert.equal(res.body.user.staffRole, undefined);
});

test('the session profile needs a session', async () => {
  const res = await api('get', '/api/v1/me');
  assert.equal(res.status, 401);
});
