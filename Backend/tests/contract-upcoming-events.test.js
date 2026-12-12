// @ts-check

/**
 * Upcoming rail checks — `GET /events/upcoming` returns `{ rows }` with
 * `{ id, kind, title, when, date }`, oldest first, as the spec describes. The
 * test adds one event for the coming days and deletes it in the finally block.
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
const date = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

/** Today plus `days` on the Nepal calendar, as `YYYY-MM-DD`. */
function nepalDayPlus(days) {
  const now = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(now);
}

test('the upcoming rail has the row fields the spec describes', async () => {
  const token = await tokenFor('priya@swams.com');
  const org = await prisma.org.findFirst({ where: { name: 'Himal Digital Pvt. Ltd.' }, select: { id: true } });
  assert.ok(org);
  const on = nepalDayPlus(2);
  let eventId = null;

  try {
    const event = await prisma.calendarEvent.create({
      data: { orgId: org.id, date: on, kind: 'meeting', title: 'Contract test sync', audience: 'all' },
    });
    eventId = event.id;

    const res = await api('get', '/api/v1/events/upcoming').set(auth(token));
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body), ['rows']);
    assert.ok(Array.isArray(res.body.rows));

    const mine = res.body.rows.find((row) => row.id === eventId);
    assert.ok(mine, 'the new event is on the rail');
    assert.equal(mine.kind, 'meeting');
    assert.equal(mine.title, 'Contract test sync');
    assert.equal(mine.when, 'all');
    assert.equal(mine.date, on);

    let previous = '';
    for (const row of res.body.rows) {
      assert.deepEqual(Object.keys(row).sort(), ['date', 'id', 'kind', 'title', 'when']);
      assert.equal(typeof row.id, 'string');
      assert.equal(typeof row.kind, 'string');
      assert.equal(typeof row.title, 'string');
      assert.ok(row.when === null || typeof row.when === 'string');
      assert.ok(date(row.date), row.date);
      assert.ok(row.date >= previous, 'rows are oldest first');
      previous = row.date;
    }
  } finally {
    if (eventId) await prisma.calendarEvent.deleteMany({ where: { id: eventId } });
  }
});

test('the upcoming rail needs a session', async () => {
  const res = await api('get', '/api/v1/events/upcoming');
  assert.equal(res.status, 401);
});
