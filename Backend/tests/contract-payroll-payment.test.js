// @ts-check

/**
 * Payroll payment contract checks — the staff directory the Employees tab reads
 * and the two payment writes it can make.
 *
 * Run: `npm test` / `npm run test:integration`.
 *
 * These tests target the seeded, isolated test database (DATABASE_URL →
 * postgresql://swams:swams@localhost:5432/swams_test) and force NODE_ENV=test
 * before any src module loads. The payment checks write into their own org
 * (`paytest_org`) with their own HR sign-in, and delete their people and
 * payslips afterwards. Every org-scoped query in another suite reads the seeded
 * org, so these rows stay out of its sight.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import request from 'supertest';

// Must run before src/config/env.js (zod schema) is evaluated.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://swams:swams@localhost:5432/swams_test';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');

const api = request(buildApp());

const HR = 'sarah@swams.com';
const STAFF = 'priya@swams.com';
const PAYMENT_METHODS = ['bank_transfer', 'cheque', 'cash', 'digital_wallet'];

// The payment fixtures live in their own org, so the seeded org never lists them.
const OWN_ORG = { id: 'paytest_org', name: 'Pay Test Org', slug: 'paytest-contract' };
const OWN_HR = {
  id: 'paytest_hr',
  email: 'paytest-hr@paytest.local',
  name: 'Pay Test HR',
};

// Rows this file owns; `before` writes them, `after` removes them.
const OWN_PEOPLE = [
  {
    id: 'paytest_no_bank',
    email: 'paytest-no-bank@paytest.local',
    name: 'Pay Test No Bank',
    bankAccount: null,
  },
  {
    id: 'paytest_bank',
    email: 'paytest-bank@paytest.local',
    name: 'Pay Test With Bank',
    bankAccount: '1234567890',
  },
  {
    id: 'paytest_bank2',
    email: 'paytest-bank-two@paytest.local',
    name: 'Pay Test Second Bank',
    bankAccount: '9876543210',
  },
];

const OWN_PAYSLIPS = [
  {
    id: 'paytest_ps_no_bank',
    employeeId: 'paytest_no_bank',
    periodId: '2026-10',
    status: 'published',
    earnings: JSON.stringify([{ code: 'basic', amount: 72000 }]),
    deductions: JSON.stringify([{ code: 'pf_employee', amount: 7200 }]),
    employer: JSON.stringify([]),
    gross: 72000,
    deductionsAmt: 7200,
    net: 64800,
    employerContributions: 0,
  },
  {
    id: 'paytest_ps_bank',
    employeeId: 'paytest_bank',
    periodId: '2026-10',
    status: 'published',
    earnings: JSON.stringify([{ code: 'basic', amount: 145000 }]),
    deductions: JSON.stringify([{ code: 'pf_employee', amount: 14500 }]),
    employer: JSON.stringify([{ code: 'pf_employer', amount: 14500 }]),
    gross: 145000,
    deductionsAmt: 14500,
    net: 130500,
    employerContributions: 14500,
  },
  // Period 2026-11 has only people with an account: a clean bank run.
  {
    id: 'paytest_ps_bank_a',
    employeeId: 'paytest_bank',
    periodId: '2026-11',
    status: 'published',
    earnings: JSON.stringify([{ code: 'basic', amount: 90000 }]),
    deductions: JSON.stringify([{ code: 'pf_employee', amount: 9000 }]),
    employer: JSON.stringify([]),
    gross: 90000,
    deductionsAmt: 9000,
    net: 81000,
    employerContributions: 0,
  },
  {
    id: 'paytest_ps_bank_b',
    employeeId: 'paytest_bank2',
    periodId: '2026-11',
    status: 'published',
    earnings: JSON.stringify([{ code: 'basic', amount: 60000 }]),
    deductions: JSON.stringify([{ code: 'pf_employee', amount: 6000 }]),
    employer: JSON.stringify([]),
    gross: 60000,
    deductionsAmt: 6000,
    net: 54000,
    employerContributions: 0,
  },
];

before(async () => {
  const seedHr = await prisma.user.findFirst({
    where: { email: HR },
    select: { passwordHash: true },
  });
  assert.ok(seedHr, 'the seeded HR user is missing — run the database seed first');

  // The org row stays between runs: an org with no people is invisible to every
  // suite, and keeping it avoids re-inserting it under another suite's read.
  await prisma.org.upsert({ where: { id: OWN_ORG.id }, update: {}, create: OWN_ORG });

  await prisma.user.upsert({
    where: { id: OWN_HR.id },
    update: { orgId: OWN_ORG.id },
    create: {
      ...OWN_HR,
      orgId: OWN_ORG.id,
      // Same hash as the seeded HR, so `password` signs in.
      passwordHash: seedHr.passwordHash,
      role: 'hr',
    },
  });

  for (const person of OWN_PEOPLE) {
    await prisma.user.upsert({
      where: { id: person.id },
      update: { orgId: OWN_ORG.id, bankAccount: person.bankAccount },
      create: {
        ...person,
        orgId: OWN_ORG.id,
        // These people never sign in, so the hash is a placeholder.
        passwordHash: 'not-used',
        role: 'staff',
      },
    });
  }

  for (const payslip of OWN_PAYSLIPS) {
    await prisma.payslip.upsert({
      where: { id: payslip.id },
      update: { status: 'published', paidAt: null, paymentMethod: null, paymentReference: null },
      create: { ...payslip, orgId: OWN_ORG.id },
    });
  }
});

after(async () => {
  const people = [...OWN_PEOPLE.map((row) => row.id), OWN_HR.id];
  await prisma.payslip.deleteMany({ where: { id: { in: OWN_PAYSLIPS.map((row) => row.id) } } });
  await prisma.salaryHistory.deleteMany({ where: { employeeId: { in: people } } });
  await prisma.compensation.deleteMany({ where: { employeeId: { in: people } } });
  await prisma.user.deleteMany({ where: { id: { in: people } } });
  await prisma.$disconnect();
});

async function tokenFor(email) {
  const res = await api
    .post('/api/v1/auth/login')
    .send({ email, password: 'password' })
    .set('Accept', 'application/json');
  assert.equal(res.status, 200, `login failed for ${email}`);
  return res.body.accessToken;
}

const auth = (token) => ({ Authorization: `Bearer ${token}` });

test('payroll staff: HR reads every person with how they are paid', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/payroll/staff').set(auth(token));

  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body.rows));
  assert.ok(res.body.rows.length > 0, 'the staff directory came back empty');

  const row = res.body.rows.find((person) => person.email === STAFF);
  assert.ok(row, 'the seeded staff member is missing from the directory');
  assert.ok(PAYMENT_METHODS.includes(row.paymentMethod));
  assert.ok('bankAccount' in row && 'compensation' in row);
});

test('payroll staff: the payment fixtures stay out of the seeded org', async () => {
  const token = await tokenFor(HR);
  const res = await api.get('/api/v1/payroll/staff').set(auth(token));

  assert.equal(res.status, 200);
  const leaked = res.body.rows.filter((person) => person.email.endsWith('@paytest.local'));
  assert.deepEqual(leaked, [], 'the seeded org lists a payment test person');
});

test('payroll staff: a staff session cannot read the directory → 403', async () => {
  const token = await tokenFor(STAFF);
  const res = await api.get('/api/v1/payroll/staff').set(auth(token));

  assert.equal(res.status, 403);
});

test('payroll staff: an unknown payment method is refused before any write → 422', async () => {
  const token = await tokenFor(HR);
  const res = await api
    .patch('/api/v1/payroll/staff/u_priya')
    .set(auth(token))
    .send({ paymentMethod: 'bitcoin' });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'validation_failed');
});

test('payroll staff: a staff session cannot change payment details → 403', async () => {
  const token = await tokenFor(STAFF);
  const res = await api
    .patch('/api/v1/payroll/staff/u_priya')
    .set(auth(token))
    .send({ paymentMethod: 'cash' });

  assert.equal(res.status, 403);
});

test('payroll payslip payment: a reference is required → 422', async () => {
  const token = await tokenFor(HR);
  const res = await api
    .patch('/api/v1/payroll/payslips/ps_unknown/pay')
    .set(auth(token))
    .send({ paymentMethod: 'cash' });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'validation_failed');
});

test('payroll payslip payment: a staff session cannot mark a payslip paid → 403', async () => {
  const token = await tokenFor(STAFF);
  const res = await api
    .patch('/api/v1/payroll/payslips/paytest_ps_bank/pay')
    .set(auth(token))
    .send({ paymentMethod: 'cash', paymentReference: 'NEFT-1' });

  assert.equal(res.status, 403);
});

test('payroll payslip payment: missing bank account blocks payment → 422', async () => {
  const token = await tokenFor(OWN_HR.email);
  const res = await api
    .patch('/api/v1/payroll/payslips/paytest_ps_no_bank/pay')
    .set(auth(token))
    .send({ paymentMethod: 'bank_transfer', paymentReference: 'NEFT-1' });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'missing_bank_account');
  assert.ok(res.body.message);
});

test('payroll payslip payment: a published slip with a bank account can be marked paid → 200', async () => {
  const token = await tokenFor(OWN_HR.email);
  const res = await api
    .patch('/api/v1/payroll/payslips/paytest_ps_bank/pay')
    .set(auth(token))
    .send({ paymentMethod: 'bank_transfer', paymentReference: 'NEFT-1' });

  assert.equal(
    res.status,
    200,
    JSON.stringify({ status: res.body.payslip?.status, code: res.body.code }),
  );
  assert.equal(res.body.payslip.status, 'paid');
  assert.equal(res.body.payslip.paymentMethod, 'bank_transfer');
  assert.equal(res.body.payslip.paymentReference, 'NEFT-1');
  assert.ok(res.body.payslip.paidAt);
});

async function statusOf(id) {
  const row = await prisma.payslip.findFirst({ where: { id }, select: { status: true } });
  return row?.status;
}

test('payroll pay-to-bank: a staff session cannot pay a period → 403', async () => {
  const token = await tokenFor(STAFF);
  const res = await api
    .post('/api/v1/payroll/payslips/pay-to-bank')
    .set(auth(token))
    .send({ periodId: '2026-11', paymentReference: 'NEFT-BATCH-1' });

  assert.equal(res.status, 403);
  assert.equal(await statusOf('paytest_ps_bank_a'), 'published');
});

test('payroll pay-to-bank: one person without an account refuses the whole run → 422', async () => {
  const token = await tokenFor(OWN_HR.email);
  const before = await statusOf('paytest_ps_bank');
  const res = await api
    .post('/api/v1/payroll/payslips/pay-to-bank')
    .set(auth(token))
    .send({ periodId: '2026-10', paymentReference: 'NEFT-BATCH-2' });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'missing_bank_account');
  assert.match(res.body.message, /Pay Test No Bank/);
  // The client needs the people by name to offer a fix in the pay dialog.
  assert.deepEqual(res.body.details.missing, [{ id: 'paytest_no_bank', name: 'Pay Test No Bank' }]);
  // Nothing in the period moved: no half-paid run.
  assert.equal(await statusOf('paytest_ps_no_bank'), 'published');
  assert.equal(await statusOf('paytest_ps_bank'), before);
});

test('payroll pay-to-bank: every published slip with an account is paid in one run → 200', async () => {
  const token = await tokenFor(OWN_HR.email);
  const res = await api
    .post('/api/v1/payroll/payslips/pay-to-bank')
    .set(auth(token))
    .send({ periodId: '2026-11', paymentReference: 'NEFT-BATCH-3' });

  assert.equal(res.status, 200, JSON.stringify({ code: res.body.code, message: res.body.message }));
  assert.equal(res.body.count, 2);

  const rows = await prisma.payslip.findMany({
    where: { id: { in: ['paytest_ps_bank_a', 'paytest_ps_bank_b'] } },
    select: { status: true, paymentMethod: true, paymentReference: true, paidAt: true },
  });
  assert.equal(rows.length, 2);
  for (const row of rows) {
    assert.equal(row.status, 'paid');
    assert.equal(row.paymentMethod, 'bank_transfer');
    assert.equal(row.paymentReference, 'NEFT-BATCH-3');
    assert.ok(row.paidAt);
  }
});

test('payroll staff: HR sets a person\'s first basic salary, and the directory shows it', async () => {
  const token = await tokenFor(OWN_HR.email);
  const res = await api
    .patch('/api/v1/payroll/staff/paytest_bank')
    .set(auth(token))
    .send({ basic: 95000 });

  assert.equal(res.status, 200, JSON.stringify({ code: res.body.code }));
  assert.equal(res.body.row.compensation.basic, 95000);

  const staff = await api.get('/api/v1/payroll/staff').set(auth(token));
  const row = staff.body.rows.find((person) => person.id === 'paytest_bank');
  assert.equal(row.compensation.basic, 95000);

  const history = await prisma.salaryHistory.findMany({ where: { employeeId: 'paytest_bank' } });
  assert.equal(history.length, 1);
  assert.equal(history[0].to, '95000');
});

test('payroll staff: a higher salary updates the same assignment and records the old one', async () => {
  const token = await tokenFor(OWN_HR.email);
  const res = await api
    .patch('/api/v1/payroll/staff/paytest_bank')
    .set(auth(token))
    .send({ basic: 105000 });

  assert.equal(res.status, 200);
  assert.equal(res.body.row.compensation.basic, 105000);

  const rows = await prisma.compensation.findMany({ where: { employeeId: 'paytest_bank' } });
  assert.equal(rows.length, 1, 'a salary change updates the one assignment');

  const history = await prisma.salaryHistory.findMany({
    where: { employeeId: 'paytest_bank' },
    orderBy: { createdAt: 'desc' },
  });
  assert.equal(history.length, 2);
  assert.equal(history[0].from, '95000');
  assert.equal(history[0].to, '105000');
});

test('payroll staff: a salary must be a whole amount above zero → 422', async () => {
  const token = await tokenFor(OWN_HR.email);
  for (const basic of [0, -5, 1.5, 20000000]) {
    const res = await api
      .patch('/api/v1/payroll/staff/paytest_bank')
      .set(auth(token))
      .send({ basic });

    assert.equal(res.status, 422, `basic=${basic} should be refused`);
    assert.equal(res.body.code, 'validation_failed');
  }

  const rows = await prisma.compensation.findMany({ where: { employeeId: 'paytest_bank' } });
  assert.equal(rows[0].basic, 105000, 'a refused salary leaves the stored one alone');
});

test('payroll staff: a staff session cannot change a salary → 403', async () => {
  const token = await tokenFor(STAFF);
  const res = await api
    .patch('/api/v1/payroll/staff/paytest_bank')
    .set(auth(token))
    .send({ basic: 1000 });

  assert.equal(res.status, 403);
});

test('payroll pay-to-bank: a period with nothing published → 422 nothing_to_pay', async () => {
  const token = await tokenFor(OWN_HR.email);
  const res = await api
    .post('/api/v1/payroll/payslips/pay-to-bank')
    .set(auth(token))
    .send({ periodId: '2026-12', paymentReference: 'NEFT-BATCH-4' });

  assert.equal(res.status, 422);
  assert.equal(res.body.code, 'nothing_to_pay');
});
