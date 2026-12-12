// @ts-check

/**
 * Calendar month checks — `GET /calendar` returns `{ from, to, days, holidays }`,
 * as the spec describes. The test adds one event for the coming days and
 * deletes it in the finally block.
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

function nepalDayPlus(days) {
  const now = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kathmandu' }).format(now);
}

test('the calendar month has the fields the spec describes', async () => {
  const token = await tokenFor('priya@swams.com');
  const org = await prisma.org.findFirst({ where: { name: 'Himal Digital Pvt. Ltd.' }, select: { id: true } });
  assert.ok(org);
  const on = nepalDayPlus(2);
  let eventId = null;

  try {
    const event = await prisma.calendarEvent.create({
      data: { orgId: org.id, date: on, kind: 'meeting', title: 'Calendar contract sync' },
    });
    eventId = event.id;

    const res = await api('get', `/api/v1/calendar?from=${on}&to=${on}`).set(auth(token));
    assert.equal(res.status, 200);
    assert.deepEqual(Object.keys(res.body).sort(), ['days', 'from', 'holidays', 'to']);
    assert.equal(res.body.from, on);
    assert.equal(res.body.to, on);

    assert.deepEqual(res.body.days.map((day) => day.date), [on]);
    const day = res.body.days[0];
    assert.deepEqual(Object.keys(day).sort(), ['date', 'events']);
    const mine = day.events.find((entry) => entry.title === 'Calendar contract sync');
    assert.ok(mine, 'the new event is on the day');
    assert.equal(mine.kind, 'meeting');
    for (const entry of day.events) {
      assert.deepEqual(Object.keys(entry).sort(), ['kind', 'title']);
      assert.equal(typeof entry.kind, 'string');
      assert.equal(typeof entry.title, 'string');
    }

    assert.ok(Array.isArray(res.body.holidays));
    for (const holiday of res.body.holidays) {
      assert.deepEqual(Object.keys(holiday).sort(), ['date', 'region', 'regionLabel', 'scope', 'title']);
      assert.ok(date(holiday.date));
      assert.equal(typeof holiday.title, 'string');
      assert.equal(typeof holiday.scope, 'string');
      assert.ok(holiday.region === null || typeof holiday.region === 'string');
      assert.ok(holiday.regionLabel === null || typeof holiday.regionLabel === 'string');
    }
  } finally {
    if (eventId) await prisma.calendarEvent.deleteMany({ where: { id: eventId } });
  }
});

test('the calendar keeps the default month and rejects bad ranges', async () => {
  const token = await tokenFor('priya@swams.com');

  const res = await api('get', '/api/v1/calendar').set(auth(token));
  assert.equal(res.status, 200);
  assert.ok(date(res.body.from) && date(res.body.to));
  assert.equal(res.body.from.slice(8), '01', 'the default range starts on day one');
  let previous = '';
  for (const day of res.body.days) {
    assert.ok(day.date >= previous, 'days ascend');
    previous = day.date;
  }

  const badDate = await api('get', '/api/v1/calendar?from=2026-1-1').set(auth(token));
  assert.equal(badDate.status, 422);
  assert.equal(badDate.body.code, 'invalid_date');

  const tooLong = await api('get', '/api/v1/calendar?from=2026-01-01&to=2026-06-30').set(auth(token));
  assert.equal(tooLong.status, 422);
  assert.equal(tooLong.body.code, 'range_too_long');

  const reversed = await api('get', '/api/v1/calendar?from=2026-12-31&to=2026-12-01').set(auth(token));
  assert.equal(reversed.status, 422);
  assert.equal(reversed.body.code, 'invalid_range');
});
