// @ts-check

/**
 * Task template checks — `GET /tasks/templates` returns `{ templates,
 * customTemplates }`, as the spec describes. The test adds one custom template
 * and deletes it in the finally block.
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

test('the template list has the fields the spec describes', async () => {
  const token = await tokenFor('priya@swams.com');
  const org = await prisma.org.findFirst({ where: { name: 'Himal Digital Pvt. Ltd.' }, select: { id: true } });
  assert.ok(org);
  let templateId = null;

  try {
    const custom = await prisma.taskTemplate.create({
      data: {
        orgId: org.id,
        name: 'Contract test board',
        payload: { description: 'From a contract test', lanes: [{ id: 'todo', name: 'To do', wipLimit: 2 }] },
      },
    });
    templateId = custom.id;

    const res = await api('get', '/api/v1/tasks/templates').set(auth(token));
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ['customTemplates', 'templates']);

    const mine = res.body.customTemplates.find((row) => row.id === templateId);
    assert.ok(mine, 'the new custom template is listed');
    assert.deepEqual(Object.keys(mine).sort(), ['createdAt', 'createdBy', 'description', 'id', 'lanes', 'name']);
    assert.equal(mine.name, 'Contract test board');
    assert.equal(mine.description, 'From a contract test');
    assert.equal(mine.lanes.length, 1);
    assert.deepEqual(Object.keys(mine.lanes[0]).sort(), ['id', 'name', 'wipLimit']);
    assert.ok(!Number.isNaN(Date.parse(mine.createdAt)));

    assert.ok(res.body.templates.length >= 5, 'the presets come first');
    assert.deepEqual(
      res.body.templates.slice(0, 5).map((row) => Object.keys(row).sort().join(',')),
      Array(5).fill('description,id,lanes,name'),
      'preset rows carry the four fixed fields',
    );
    for (const preset of res.body.templates) {
      assert.equal(typeof preset.id, 'string');
      assert.equal(typeof preset.name, 'string');
      assert.equal(typeof preset.description, 'string');
      assert.ok(Array.isArray(preset.lanes));
      for (const lane of preset.lanes) {
        assert.deepEqual(Object.keys(lane).sort(), ['id', 'name', 'wipLimit']);
        assert.equal(typeof lane.id, 'string');
        assert.ok(lane.name === null || typeof lane.name === 'string');
        assert.ok(lane.wipLimit === null || Number.isInteger(lane.wipLimit));
      }
    }

    assert.ok(res.body.templates.some((row) => row.id === templateId), 'a custom row also sits in templates');
    assert.equal(res.body.templates.length, 5 + res.body.customTemplates.length);
  } finally {
    if (templateId) await prisma.taskTemplate.deleteMany({ where: { id: templateId } });
  }
});

test('the template list needs a session', async () => {
  const res = await api('get', '/api/v1/tasks/templates');
  assert.equal(res.status, 401);
});
