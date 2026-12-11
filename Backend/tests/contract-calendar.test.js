// @ts-check

/**
 * Calendar checks — the `/attendance/calendar?month=YYYY-MM` shape the spec
 * describes: one row per day, with a status, and the worked fields on days that
 * have passed.
 *
 * Run: `npm test`.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import request from 'supertest';

process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { nepalToday } = await import('../src/common/time.js');

const app = buildApp();
const api = (method, path) => request(app)[method](path);

async function tokenFor(email) {
  const res = await api('post', '/api/v1/auth/login').send({ email, password: 'password' });
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });
const hhmm = (value) => typeof value === 'string' && /^\d{2}:\d{2}$/.test(value);

test('a month calendar has the day fields the spec describes', async () => {
  const token = await tokenFor('priya@swams.com');
  const today = nepalToday();
  const month = today.slice(0, 7);
  const [year, monthNumber] = month.split('-').map(Number);
  const total = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();

  const res = await api('get', `/api/v1/attendance/calendar?month=${month}`).set(auth(token));
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['days', 'month']);
  assert.equal(res.body.month, month);
  assert.equal(res.body.days.length, total, 'one row per day of the month');

  for (const day of res.body.days) {
    assert.ok(day.date.startsWith(`${month}-`), day.date);
    assert.ok(day.status === null || typeof day.status === 'string', `${day.date} status`);
    if (day.date > today) {
      assert.deepEqual(Object.keys(day).sort(), ['date', 'status']);
      assert.equal(day.status, null, 'a future day has no status yet');
      continue;
    }
    assert.deepEqual(Object.keys(day).sort(), [
      'clockIn',
      'clockOut',
      'date',
      'status',
      'workedMinutes',
    ]);
    assert.ok(Number.isInteger(day.workedMinutes), `${day.date} workedMinutes`);
    assert.ok(day.clockIn === null || hhmm(day.clockIn), `${day.date} clockIn`);
    assert.ok(day.clockOut === null || hhmm(day.clockOut), `${day.date} clockOut`);
  }
});

test('the calendar rejects a month that is not YYYY-MM', async () => {
  const token = await tokenFor('priya@swams.com');

  for (const query of ['', '?month=2026-13', '?month=december']) {
    const res = await api('get', `/api/v1/attendance/calendar${query}`).set(auth(token));
    assert.equal(res.status, 422, query);
    assert.equal(res.body.code, 'invalid_month', query);
  }
});
