// @ts-check

/**
 * Checklist patch checks — `PATCH /tasks/:id/checklist/:itemId` ticks or unticks
 * one item and answers the task, as the spec describes. The test makes its own
 * task and item, and removes them in `finally`.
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

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

test('a checklist patch ticks the item and answers the task', async () => {
  const staff = await tokenFor('priya@swams.com');
  let taskId = null;

  try {
    const created = await api('post', '/api/v1/tasks').set(auth(staff)).send({ title: 'Checklist patch task' });
    assert.equal(created.status, 201, created.text);
    taskId = created.body.record.id;
    const item = await prisma.taskChecklistItem.create({ data: { taskId, title: 'Contract item', done: false } });

    const res = await api('patch', `/api/v1/tasks/${taskId}/checklist/${item.id}`).set(auth(staff)).send({ done: true });
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body), ['record']);
    assert.equal(res.body.record.id, taskId);

    const stored = await prisma.taskChecklistItem.findUnique({ where: { id: item.id } });
    assert.equal(stored.done, true);

    const bad = await api('patch', `/api/v1/tasks/${taskId}/checklist/${item.id}`).set(auth(staff)).send({ done: 'yes' });
    assert.equal(bad.status, 422);
    assert.equal(bad.body.code, 'invalid_done');

    const missing = await api('patch', `/api/v1/tasks/${taskId}/checklist/no_such_item`).set(auth(staff)).send({ done: true });
    assert.equal(missing.status, 404);
    assert.equal(missing.body.code, 'item_not_found');
  } finally {
    if (taskId) await prisma.task.deleteMany({ where: { id: taskId } });
  }
});

test('a checklist patch needs a session', async () => {
  const res = await api('patch', '/api/v1/tasks/a/checklist/b').send({ done: true });
  assert.equal(res.status, 401);
});
