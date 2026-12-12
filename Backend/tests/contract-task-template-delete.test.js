// @ts-check

/**
 * Template delete checks — `DELETE /tasks/templates/:id` answers the deleted
 * template, as the spec describes. The test creates its own template through
 * `POST /tasks/templates` and removes it in `finally`.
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

test('a template delete returns the row it removed', async () => {
  const manager = await tokenFor('ramesh@swams.com');
  const staff = await tokenFor('priya@swams.com');
  let templateId = null;

  try {
    const created = await api('post', '/api/v1/tasks/templates')
      .set(auth(manager))
      .send({ name: 'Contract delete board', lanes: [{ id: 'todo', name: 'To do', wipLimit: null }] });
    assert.equal(created.status, 201);
    templateId = created.body.template.id;

    const denied = await api('delete', `/api/v1/tasks/templates/${templateId}`).set(auth(staff));
    assert.equal(denied.status, 403);
    assert.equal(denied.body.code, 'not_allowed');

    const res = await api('delete', `/api/v1/tasks/templates/${templateId}`).set(auth(manager));
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body), ['template']);
    assert.equal(res.body.template.id, templateId);
    assert.equal(res.body.template.name, 'Contract delete board');
    templateId = null;
    assert.equal(await prisma.taskTemplate.count({ where: { id: res.body.template.id } }), 0);

    const list = await api('get', '/api/v1/tasks/templates').set(auth(manager));
    assert.ok(Array.isArray(list.body.customTemplates));
    assert.ok(!list.body.customTemplates.some((row) => row.id === created.body.template.id));

    const again = await api('delete', `/api/v1/tasks/templates/${created.body.template.id}`).set(auth(manager));
    assert.equal(again.status, 404);
  } finally {
    if (templateId) await prisma.taskTemplate.deleteMany({ where: { id: templateId } });
  }
});

test('a template delete needs a session', async () => {
  const res = await api('delete', '/api/v1/tasks/templates/anything');
  assert.equal(res.status, 401);
});
