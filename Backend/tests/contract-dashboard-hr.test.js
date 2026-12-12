// @ts-check

/**
 * HR dashboard checks — `GET /dashboard/hr` returns the action queue, who is on
 * leave and recent activity, as the spec describes. The test only reads.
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
const date = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const stamp = (value) => typeof value === 'string' && !Number.isNaN(Date.parse(value));

function checkActor(actor) {
  assert.deepEqual(Object.keys(actor).sort(), ['id', 'initials', 'name']);
  assert.equal(typeof actor.id, 'string');
  assert.equal(typeof actor.name, 'string');
  assert.equal(typeof actor.initials, 'string');
}

test('the HR dashboard has the fields the spec describes', async () => {
  const token = await tokenFor('sarah@swams.com');

  const res = await api('get', '/api/v1/dashboard/hr').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['actionQueue', 'asOf', 'presence', 'recentActivity', 'scope']);
  assert.ok(date(res.body.asOf), res.body.asOf);
  assert.equal(res.body.scope, 'organization');

  const queue = res.body.actionQueue;
  assert.deepEqual(Object.keys(queue).sort(), ['pendingCorrections', 'pendingLeave']);
  for (const item of [...queue.pendingLeave, ...queue.pendingCorrections]) {
    assert.deepEqual(Object.keys(item).sort(), ['createdAt', 'id', 'kind', 'requester', 'status', 'title']);
    assert.equal(typeof item.id, 'string');
    assert.ok(['leave', 'correction'].includes(item.kind));
    assert.equal(typeof item.title, 'string');
    assert.equal(typeof item.status, 'string');
    assert.ok(stamp(item.createdAt));
    checkActor(item.requester);
  }
  for (const item of queue.pendingLeave) {
    assert.equal(item.kind, 'leave');
    assert.equal(item.status, 'pending');
  }
  for (const item of queue.pendingCorrections) {
    assert.equal(item.kind, 'correction');
    assert.equal(item.status, 'in_review');
  }

  assert.deepEqual(Object.keys(res.body.presence), ['onLeaveToday']);
  for (const person of res.body.presence.onLeaveToday) checkActor(person);

  assert.ok(Array.isArray(res.body.recentActivity));
  for (const entry of res.body.recentActivity) {
    assert.deepEqual(Object.keys(entry).sort(), ['action', 'actor', 'createdAt', 'id']);
    assert.equal(typeof entry.action, 'string');
    assert.equal(typeof entry.actor, 'string');
    assert.ok(stamp(entry.createdAt));
  }
});

test('the HR dashboard stays closed to staff', async () => {
  const token = await tokenFor('priya@swams.com');

  const denied = await api('get', '/api/v1/dashboard/hr').set(auth(token));
  assert.equal(denied.status, 403);
  assert.equal(denied.body.code, 'forbidden');

  const anonymous = await api('get', '/api/v1/dashboard/hr');
  assert.equal(anonymous.status, 401);
});
