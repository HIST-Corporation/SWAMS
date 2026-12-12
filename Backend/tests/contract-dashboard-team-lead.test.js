// @ts-check

/**
 * Team lead dashboard checks — `GET /dashboard/team-lead` returns team counters,
 * workload, corrections and blockers, as the spec describes. The test only
 * reads.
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
const orNull = (value) => value === null || typeof value === 'string';

test('the team lead dashboard has the fields the spec describes', async () => {
  const token = await tokenFor('anita@swams.com');

  const res = await api('get', '/api/v1/dashboard/team-lead').set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['asOf', 'blockers', 'corrections', 'scope', 'team', 'workload']);
  assert.ok(date(res.body.asOf), res.body.asOf);
  assert.equal(res.body.scope, 'team');

  const team = res.body.team;
  assert.deepEqual(Object.keys(team).sort(), ['absent', 'headcount', 'onLeave', 'present']);
  assert.equal(team.headcount, 3, 'Anita leads the Frontend team');
  for (const key of ['absent', 'headcount', 'onLeave', 'present']) {
    assert.ok(Number.isInteger(team[key]) && team[key] >= 0, `${key} is a count`);
  }

  assert.ok(Array.isArray(res.body.workload));
  for (const task of res.body.workload) {
    assert.deepEqual(Object.keys(task).sort(), ['assigneeId', 'due', 'id', 'lane', 'priority', 'reviewerId', 'title']);
    assert.equal(typeof task.id, 'string');
    assert.equal(typeof task.title, 'string');
    assert.equal(typeof task.priority, 'string');
    assert.equal(typeof task.lane, 'string');
    assert.ok(orNull(task.assigneeId));
    assert.ok(orNull(task.reviewerId));
    assert.ok(orNull(task.due));
  }

  assert.ok(Array.isArray(res.body.corrections));
  for (const row of res.body.corrections) {
    assert.deepEqual(Object.keys(row).sort(), ['createdAt', 'id', 'requester', 'status']);
    assert.deepEqual(Object.keys(row.requester).sort(), ['id', 'initials', 'name']);
  }

  assert.ok(res.body.blockers.length > 0, 'the seed has tasks in review');
  for (const row of res.body.blockers) {
    assert.deepEqual(Object.keys(row).sort(), ['assigneeId', 'id', 'lane', 'title']);
    assert.ok(['review', 'revision'].includes(row.lane));
  }
});

test('the team lead dashboard stays closed to staff', async () => {
  const token = await tokenFor('priya@swams.com');

  const denied = await api('get', '/api/v1/dashboard/team-lead').set(auth(token));
  assert.equal(denied.status, 403);

  const anonymous = await api('get', '/api/v1/dashboard/team-lead');
  assert.equal(anonymous.status, 401);
});
