import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { payrollHandlers } from './handlers.js';
import { setAuth } from '../../auth/mocks/authState.js';

globalThis.location = new URL('http://localhost/');

const server = setupServer(...payrollHandlers);

beforeAll(() => {
  setAuth({ token: 'tok_pay', sessionKey: 'hr' });
  server.listen({ onUnhandledFrame: 'error' });
});
afterAll(() => server.close());

const auth = { Authorization: 'Bearer tok_pay' };
const base = 'http://localhost/api/v1/payroll';
const headers = { ...auth, 'content-type': 'application/json' };

describe('payroll workflow mock', () => {
  it('exposes the run, structures and reports to the org lens', async () => {
    const run = await (await fetch(`${base}/run`, { headers: auth })).json();
    expect(run.run.stage).toBe('review');
    expect(run.run.exceptions.length).toBeGreaterThan(0);

    const structures = await (await fetch(`${base}/structures`, { headers: auth })).json();
    expect(structures.rows.length).toBeGreaterThan(0);

    const report = await (await fetch(`${base}/reports?type=register`, { headers: auth })).json();
    expect(report.rows.length).toBeGreaterThan(0);
    expect(report.csv.split('\n').length).toBeGreaterThan(1);
  });

  it('blocks approval while exceptions are open', async () => {
    const blocked = await fetch(`${base}/run/transition`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'sendApproval' }),
    });
    expect(blocked.status).toBe(422);
    expect((await blocked.json()).code).toBe('exceptions_open');
  });

  it('runs review → approval → finalize → publish with its guards', async () => {
    const run = await (await fetch(`${base}/run`, { headers: auth })).json();
    for (const exception of run.run.exceptions) {
      const res = await fetch(`${base}/run/exceptions/${exception.id}`, {
        method: 'POST',
        headers,
      });
      expect(res.status).toBe(200);
    }

    const sent = await fetch(`${base}/run/transition`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'sendApproval' }),
    });
    expect(sent.status).toBe(200);
    expect((await sent.json()).run.stage).toBe('approval');

    const noNote = await fetch(`${base}/run/transition`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'approve' }),
    });
    expect(noNote.status).toBe(422);
    expect((await noNote.json()).code).toBe('note_required');

    const approved = await fetch(`${base}/run/transition`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'approve', note: 'Checked against attendance.' }),
    });
    expect(approved.status).toBe(200);
    expect((await approved.json()).run.stage).toBe('finalize');

    const noConfirm = await fetch(`${base}/run/transition`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'publish' }),
    });
    expect(noConfirm.status).toBe(422);
    expect((await noConfirm.json()).code).toBe('confirm_required');

    const published = await fetch(`${base}/run/transition`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'publish', confirm: true }),
    });
    expect(published.status).toBe(200);
    expect((await published.json()).run.periodStatus).toBe('published');
  });

  it('refuses processing without payroll.manage', async () => {
    setAuth({ token: 'tok_pay', sessionKey: 'ceo' });
    const res = await fetch(`${base}/run/transition`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ action: 'publish', confirm: true }),
    });
    expect(res.status).toBe(403);
    setAuth({ token: 'tok_pay', sessionKey: 'hr' });
  });

  it('refuses org reads for a self session', async () => {
    setAuth({ token: 'tok_pay', sessionKey: 'staff' });
    const res = await fetch(`${base}/compensation?scope=org`, { headers: auth });
    expect(res.status).toBe(403);
    setAuth({ token: 'tok_pay', sessionKey: 'hr' });
  });

  it('lists the roster with how each person is paid, but leaves out HR and leads', async () => {
    const res = await fetch(`${base}/staff`, { headers: auth });
    expect(res.status).toBe(200);
    const { rows } = await res.json();

    expect(rows.length).toBeGreaterThan(0);
    const ids = rows.map((row) => row.id);
    for (const id of ['u_aarav', 'u_sarah', 'u_sita', 'u_ramesh', 'u_anita', 'u_nabin']) {
      expect(ids).not.toContain(id);
    }
    expect(ids).toContain('u_priya');
    for (const row of rows) {
      expect(row).toHaveProperty('bankAccount');
      expect(row).toHaveProperty('paymentMethod');
      expect(row).toHaveProperty('compensation');
    }
  });

  it('changes a salary in place and records the change in history', async () => {
    const res = await fetch(`${base}/staff/u_james`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ basic: 100000 }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).row.compensation.basic).toBe(100000);

    const compensation = await (
      await fetch(`${base}/compensation?scope=org`, { headers: auth })
    ).json();
    const james = compensation.rows.filter((row) => row.employee.id === 'u_james');
    expect(james.length).toBe(1);
    expect(james[0].basic).toBe(100000);

    const change = compensation.history.find(
      (row) => row.employeeId === 'u_james' && row.to === '100000',
    );
    expect(change).toBeTruthy();
    expect(change.from).toBe('92000');
    expect(change.createdAt).toBeTruthy();
  });

  it('refuses a salary that is not a whole amount above zero', async () => {
    for (const basic of [0, -1000, 12.5, 20000000]) {
      const res = await fetch(`${base}/staff/u_priya`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ basic }),
      });
      expect(res.status).toBe(422);
      expect((await res.json()).code).toBe('validation_failed');
    }

    const staff = await (await fetch(`${base}/staff`, { headers: auth })).json();
    const priya = staff.rows.find((row) => row.id === 'u_priya');
    expect(priya.compensation.basic).toBe(72000);
  });

  it('refuses an empty bank account and keeps the one on file', async () => {
    const res = await fetch(`${base}/staff/u_priya`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ bankAccount: '' }),
    });
    expect(res.status).toBe(422);
    expect((await res.json()).code).toBe('validation_failed');

    const staff = await (await fetch(`${base}/staff`, { headers: auth })).json();
    expect(staff.rows.find((row) => row.id === 'u_priya').bankAccount).toBe('0106789012345006');
  });

  it('gives a person with no salary a first assignment and a history row from zero', async () => {
    const before = await (await fetch(`${base}/staff`, { headers: auth })).json();
    expect(before.rows.find((row) => row.id === 'u_aarati').compensation).toBeNull();

    const res = await fetch(`${base}/staff/u_aarati`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ basic: 95000 }),
    });
    expect(res.status).toBe(200);
    expect((await res.json()).row.compensation.basic).toBe(95000);

    const compensation = await (
      await fetch(`${base}/compensation?scope=org`, { headers: auth })
    ).json();
    const aarati = compensation.rows.filter((row) => row.employee.id === 'u_aarati');
    expect(aarati.length).toBe(1);
    expect(aarati[0].basic).toBe(95000);

    const change = compensation.history.find(
      (row) => row.employeeId === 'u_aarati' && row.to === '95000',
    );
    expect(change).toBeTruthy();
    expect(change.from).toBe('0');
    expect(change.createdAt).toBeTruthy();
    expect(change).not.toHaveProperty('employee');
    expect(change).not.toHaveProperty('date');
  });

  it('names the people who block a bank run, so the dialog can ask for an account', async () => {
    const staff = await (await fetch(`${base}/staff`, { headers: auth })).json();
    const noAccount = staff.rows.find((row) => !row.bankAccount);
    expect(noAccount).toBeTruthy();

    const slips = await (await fetch(`${base}/payslips?scope=org`, { headers: auth })).json();
    const periodId = slips.rows.find(
      (row) => row.status === 'published' && row.employee.id === noAccount.id,
    )?.periodId;
    expect(periodId).toBeTruthy();

    const res = await fetch(`${base}/payslips/pay-to-bank`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ periodId, paymentReference: 'NEFT-BATCH-9' }),
    });
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.code).toBe('missing_bank_account');
    expect(body.details.missing).toEqual([{ id: noAccount.id, name: noAccount.name }]);
  });

  it('pays a slip whose person has a bank account and refuses one without', async () => {
    const pay = (id) =>
      fetch(`${base}/payslips/${id}/pay`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ paymentMethod: 'bank_transfer', paymentReference: 'NEFT-MOCK-1' }),
      });

    // Priya has an account on file; James has none yet.
    const paid = await pay('ps_202609_priya');
    expect(paid.status).toBe(200);
    expect((await paid.json()).payslip.status).toBe('paid');

    const blocked = await pay('ps_202609_james');
    expect(blocked.status).toBe(422);
    expect((await blocked.json()).code).toBe('missing_bank_account');
  });
});
