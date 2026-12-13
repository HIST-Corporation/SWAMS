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
