import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { setupServer } from 'msw/node';
import { peopleHandlers } from './handlers.js';
import { setAuth } from '../../auth/mocks/authState.js';
import { resetPeopleStore } from '../../../mocks/peopleStore.js';

globalThis.location = new URL('http://localhost/');

const server = setupServer(...peopleHandlers);

beforeAll(() => {
  setAuth({ token: 'tok_people', sessionKey: 'hr' });
  server.listen({ onUnhandledFrame: 'error' });
});
beforeEach(() => {
  resetPeopleStore();
  setAuth({ token: 'tok_people', sessionKey: 'hr' });
});
afterAll(() => server.close());

const auth = { Authorization: 'Bearer tok_people' };
const base = 'http://localhost/api/v1';

describe('people mock contract', () => {
  it('rejects an unauthenticated request', async () => {
    const res = await fetch(`${base}/people`);
    expect(res.status).toBe(401);
    expect((await res.json()).code).toBe('unauthenticated');
  });

  it('serves the directory with filters', async () => {
    const res = await fetch(`${base}/people?dept=engineering&status=active`, { headers: auth });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.rows.length).toBeGreaterThan(0);
    for (const row of body.rows) {
      expect(row.dept).toBe('engineering');
      expect(row.status).toBe('active');
      // Restricted sections never travel in a directory row.
      expect(row).not.toHaveProperty('personal');
      expect(row).not.toHaveProperty('compensation');
    }
  });

  it('creates an employee and returns the new record', async () => {
    const res = await fetch(`${base}/people`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Maya Karki',
        email: 'maya.karki@swams.com',
        dept: 'design',
        team: 'Design',
        designationKey: 'design',
        joinDate: '2026-11-01',
      }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.person.name).toBe('Maya Karki');
    expect(body.person.employeeId).toMatch(/^HD-/);

    const list = await (await fetch(`${base}/people?q=maya`, { headers: auth })).json();
    expect(list.rows.some((row) => row.name === 'Maya Karki')).toBe(true);
  });

  it('refuses a duplicate email', async () => {
    const res = await fetch(`${base}/people`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Priya Duplicate',
        email: 'priya@swams.com',
        dept: 'engineering',
        designationKey: 'frontend',
        joinDate: '2026-11-01',
      }),
    });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('email_taken');
  });

  it('forbids people administration without users.manage', async () => {
    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const res = await fetch(`${base}/people`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Should Not Exist',
        email: 'no@swams.com',
        dept: 'engineering',
        designationKey: 'qa',
        joinDate: '2026-11-01',
      }),
    });
    expect(res.status).toBe(403);
  });

  it('hides personal and document data from a manager session', async () => {
    setAuth({ token: 'tok_people', sessionKey: 'manager' });
    const res = await fetch(`${base}/people/u_priya`, { headers: auth });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.person.personal).toBeNull();
    expect(body.person.phone).toBeNull();
    expect(body.person.address).toBeNull();
    expect(body.person.documents).toEqual([]);
    expect(body.access.canEdit).toBe(false);
  });

  it('lets HR edit Personal tab fields and refuses a bad date', async () => {
    const res = await fetch(`${base}/people/u_priya`, {
      method: 'PATCH',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '+977 98-1111-2222',
        address: 'Baneshwor, Kathmandu',
        personal: {
          dateOfBirth: '1995-04-12',
          citizenshipNo: '27-01-70-12345',
          panNo: '601234567',
          emergencyName: 'Asha Rai',
          emergencyPhone: '+977 98-3333-4444',
        },
      }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.person.phone).toBe('+977 98-1111-2222');
    expect(body.person.address).toBe('Baneshwor, Kathmandu');
    expect(body.person.personal).toMatchObject({
      dateOfBirth: '1995-04-12',
      citizenshipNo: '27-01-70-12345',
      panNo: '601234567',
      emergencyName: 'Asha Rai',
      emergencyPhone: '+977 98-3333-4444',
    });

    const badDate = await fetch(`${base}/people/u_priya`, {
      method: 'PATCH',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ personal: { dateOfBirth: '12-04-1995' } }),
    });
    expect(badDate.status).toBe(422);
    expect((await badDate.json()).code).toBe('invalid_personal');

    const impossibleDate = await fetch(`${base}/people/u_priya`, {
      method: 'PATCH',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ personal: { dateOfBirth: '1995-02-30' } }),
    });
    expect(impossibleDate.status).toBe(422);
    expect((await impossibleDate.json()).code).toBe('invalid_personal');

    const longPhone = await fetch(`${base}/people/u_priya`, {
      method: 'PATCH',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ phone: '9'.repeat(41) }),
    });
    expect(longPhone.status).toBe(422);
    expect((await longPhone.json()).code).toBe('invalid_personal');

    const cleared = await fetch(`${base}/people/u_priya`, {
      method: 'PATCH',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '   ',
        address: '',
        personal: {
          dateOfBirth: '',
          citizenshipNo: ' ',
          panNo: '',
          emergencyName: '',
          emergencyPhone: '',
        },
      }),
    });
    expect(cleared.status).toBe(200);
    const clearedBody = await cleared.json();
    expect(clearedBody.person.phone).toBeNull();
    expect(clearedBody.person.address).toBeNull();
    expect(clearedBody.person.personal).toEqual({
      dateOfBirth: null,
      citizenshipNo: '',
      panNo: '',
      emergencyName: '',
      emergencyPhone: '',
    });
  });

  it('records a lifecycle change instead of deleting history', async () => {
    const missingReason = await fetch(`${base}/people/u_bibek/status`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'former' }),
    });
    expect(missingReason.status).toBe(422);
    expect((await missingReason.json()).code).toBe('reason_required');

    const res = await fetch(`${base}/people/u_priya/status`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'notice', reason: 'Resignation received.', effectiveDate: '2026-11-30' }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.person.status).toBe('notice');
    expect(body.person.history.some((entry) => entry.type === 'status')).toBe(true);
    // The record and its documents still exist.
    expect(body.person.documents.length).toBeGreaterThan(0);
  });

  it('serves the onboarding and offboarding register to HR only', async () => {
    const res = await fetch(`${base}/people/checklists`, { headers: auth });
    expect(res.status).toBe(200);
    const body = await res.json();
    const sunita = body.rows.find((row) => row.person.id === 'u_sunita');
    expect(sunita.type).toBe('onboarding');
    expect(sunita.status).toBe('in_progress');
    expect(sunita.outstanding).toBe(sunita.total - sunita.done);
    expect(sunita.items).toHaveLength(sunita.total);
    expect(body.rows.some((row) => row.person.id === 'u_bibek' && row.type === 'offboarding')).toBe(true);

    const filtered = await (await fetch(`${base}/people/checklists?type=offboarding`, { headers: auth })).json();
    expect(filtered.rows.every((row) => row.type === 'offboarding')).toBe(true);

    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const denied = await fetch(`${base}/people/checklists`, { headers: auth });
    expect(denied.status).toBe(403);
  });

  it('opens an onboarding checklist for a new employee and closes it on the last item', async () => {
    const created = await (
      await fetch(`${base}/people`, {
        method: 'POST',
        headers: { ...auth, 'content-type': 'application/json' },
        body: JSON.stringify({
          name: 'Niraj Shrestha',
          email: 'niraj.shrestha@swams.com',
          dept: 'engineering',
          designationKey: 'qa',
          joinDate: '2026-12-01',
        }),
      })
    ).json();

    const list = await (
      await fetch(`${base}/people/${created.person.id}/checklists`, { headers: auth })
    ).json();
    expect(list.rows).toHaveLength(1);
    const checklist = list.rows[0];
    expect(checklist.type).toBe('onboarding');
    expect(checklist.source).toBe('joined');
    expect(checklist.items[0].dueDate).toBeTruthy();

    let current = checklist;
    while (current.status === 'in_progress') {
      const item = current.items.find((row) => !row.done);
      const res = await fetch(`${base}/people/checklists/${current.id}/items/${item.key}`, {
        method: 'PATCH',
        headers: { ...auth, 'content-type': 'application/json' },
        body: JSON.stringify({ done: true }),
      });
      expect(res.status).toBe(200);
      current = (await res.json()).checklist;
    }
    expect(current.status).toBe('complete');
    expect(current.overdue).toBe(0);

    const closed = await fetch(`${base}/people/checklists/${current.id}/items/${current.items[0].key}`, {
      method: 'PATCH',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ done: true }),
    });
    expect(closed.status).toBe(409);
    expect((await closed.json()).code).toBe('checklist_closed');

    const profile = await (await fetch(`${base}/people/${created.person.id}`, { headers: auth })).json();
    expect(profile.person.history.some((entry) => entry.summaryKey === 'checklistCompleted')).toBe(true);
  });

  it('starts offboarding when an employee moves to notice and refuses a duplicate register', async () => {
    const change = await fetch(`${base}/people/u_priya/status`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'notice', reason: 'Resignation received.', effectiveDate: '2026-12-01' }),
    });
    expect(change.status).toBe(200);

    const list = await (
      await fetch(`${base}/people/u_priya/checklists`, { headers: auth })
    ).json();
    const offboarding = list.rows.find((row) => row.type === 'offboarding');
    expect(offboarding).toBeTruthy();
    expect(offboarding.status).toBe('in_progress');
    expect(offboarding.startDate).toBe('2026-12-01');

    const duplicate = await fetch(`${base}/people/u_priya/checklists`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'offboarding' }),
    });
    expect(duplicate.status).toBe(409);
    expect((await duplicate.json()).code).toBe('already_started');
  });

  it('stores document metadata only', async () => {
    const res = await fetch(`${base}/people/u_priya/documents`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'PAN certificate', category: 'identity' }),
    });
    expect(res.status).toBe(201);
    const { document } = await res.json();
    expect(document.storage).toBe('metadata_only');
  });

  it('lets a staff member see their own record, salary and requests', async () => {
    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const res = await fetch(`${base}/people/me/record`, { headers: auth });
    expect(res.status).toBe(200);
    const record = await res.json();
    expect(record.person.id).toBe('u_priya');
    expect(record.compensation.basic).toBe(72000);
    expect(record.requests).toHaveLength(1);
    expect(record.requests[0].kind).toBe('salary');
    expect(record.requests[0].employee.name).toBe('Priya Sharma');
  });

  it('refuses a staff request with a bad payload and accepts a good one', async () => {
    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const headers = { ...auth, 'content-type': 'application/json' };
    const bad = await fetch(`${base}/people/change-requests`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ kind: 'salary', payload: { basic: 0 } }),
    });
    expect(bad.status).toBe(422);

    const good = await fetch(`${base}/people/change-requests`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ kind: 'bank_account', payload: { bankAccount: '0123456789' }, note: 'New account' }),
    });
    expect(good.status).toBe(201);
    const created = await good.json();
    expect(created.request.status).toBe('pending');
    expect(created.request.employee.id).toBe('u_priya');

    // A staff member cannot approve their own request.
    const selfApprove = await fetch(`${base}/people/change-requests/${created.request.id}/decision`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ decision: 'approve' }),
    });
    expect(selfApprove.status).toBe(403);
  });

  it('applies an approved salary request and records the history row', async () => {
    const decide = await fetch(`${base}/people/change-requests/req_seed_1/decision`, {
      method: 'POST',
      headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ decision: 'approve', note: 'Approved after review' }),
    });
    expect(decide.status).toBe(200);
    const decided = await decide.json();
    expect(decided.request.status).toBe('approved');
    expect(decided.request.reviewNote).toBe('Approved after review');

    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const record = await (await fetch(`${base}/people/me/record`, { headers: auth })).json();
    expect(record.compensation.basic).toBe(76000);
    expect(record.requests[0].status).toBe('approved');
  });

  it('applies an approved bank account request to the staff roster', async () => {
    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const headers = { ...auth, 'content-type': 'application/json' };
    const created = await (
      await fetch(`${base}/people/change-requests`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ kind: 'bank_account', payload: { bankAccount: '999888777' } }),
      })
    ).json();
    setAuth({ token: 'tok_people', sessionKey: 'hr' });
    const decide = await fetch(`${base}/people/change-requests/${created.request.id}/decision`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ decision: 'approve' }),
    });
    expect(decide.status).toBe(200);
    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const record = await (await fetch(`${base}/people/me/record`, { headers: auth })).json();
    expect(record.person.bankAccount).toBe('999888777');
  });

  it('rejects a request with a note, and a document request adds the document on approval', async () => {
    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const headers = { ...auth, 'content-type': 'application/json' };
    const docRequest = await (
      await fetch(`${base}/people/change-requests`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          kind: 'document',
          payload: { name: 'Degree certificate', category: 'certificate' },
        }),
      })
    ).json();

    setAuth({ token: 'tok_people', sessionKey: 'hr' });
    const approved = await fetch(`${base}/people/change-requests/${docRequest.request.id}/decision`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ decision: 'approve' }),
    });
    expect(approved.status).toBe(200);

    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const record = await (await fetch(`${base}/people/me/record`, { headers: auth })).json();
    expect(record.documents.some((doc) => doc.name === 'Degree certificate')).toBe(true);

    // A second decision on the same request is refused.
    setAuth({ token: 'tok_people', sessionKey: 'hr' });
    const again = await fetch(`${base}/people/change-requests/${docRequest.request.id}/decision`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ decision: 'reject' }),
    });
    expect(again.status).toBe(422);
  });

  it('lets HR edit and remove a document record', async () => {
    const headers = { ...auth, 'content-type': 'application/json' };
    const profile = await (await fetch(`${base}/people/u_priya`, { headers: auth })).json();
    const doc = profile.person.documents[0];
    expect(doc).toBeTruthy();

    const edited = await fetch(`${base}/people/u_priya/documents/${doc.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ name: 'Employment contract (signed)', category: 'contract' }),
    });
    expect(edited.status).toBe(200);
    expect((await edited.json()).document.name).toBe('Employment contract (signed)');

    const removed = await fetch(`${base}/people/u_priya/documents/${doc.id}`, {
      method: 'DELETE',
      headers: auth,
    });
    expect(removed.status).toBe(200);
    const after = await (await fetch(`${base}/people/u_priya`, { headers: auth })).json();
    expect(after.person.documents.some((row) => row.id === doc.id)).toBe(false);
  });

  it('stores a file attached to a document request and lets HR download it after approval', async () => {
    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const headers = { ...auth, 'content-type': 'application/json' };
    const created = await (
      await fetch(`${base}/people/change-requests`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          kind: 'document',
          payload: { name: 'PAN certificate', category: 'identity' },
        }),
      })
    ).json();

    const bytes = new TextEncoder().encode('%PDF-1.4 sample file');
    const uploaded = await fetch(`${base}/people/change-requests/${created.request.id}/file`, {
      method: 'PUT',
      headers: {
        ...auth,
        'content-type': 'application/octet-stream',
        'x-file-name': encodeURIComponent('PAN card.pdf'),
        'x-file-type': 'application/pdf',
      },
      body: bytes,
    });
    expect(uploaded.status).toBe(200);
    const uploadedBody = await uploaded.json();
    expect(uploadedBody.request.fileName).toBe('PAN card.pdf');
    expect(uploadedBody.request.fileSize).toBe(bytes.length);

    // HR can review the attached file while the request is pending.
    setAuth({ token: 'tok_people', sessionKey: 'hr' });
    const pendingFile = await fetch(`${base}/people/change-requests/${created.request.id}/file`, {
      headers: auth,
    });
    expect(pendingFile.status).toBe(200);
    expect(pendingFile.headers.get('content-type')).toBe('application/pdf');
    expect(new Uint8Array(await pendingFile.arrayBuffer())).toEqual(bytes);

    const approved = await fetch(`${base}/people/change-requests/${created.request.id}/decision`, {
      method: 'POST',
      headers,
      body: JSON.stringify({ decision: 'approve' }),
    });
    expect(approved.status).toBe(200);

    // After approval the file is on the document and both staff and HR can download it.
    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const record = await (await fetch(`${base}/people/me/record`, { headers: auth })).json();
    const doc = record.documents.find((row) => row.name === 'PAN certificate');
    expect(doc.fileName).toBe('PAN card.pdf');
    const staffDownload = await fetch(`${base}/people/u_priya/documents/${doc.id}/file`, {
      headers: auth,
    });
    expect(staffDownload.status).toBe(200);
    expect(new Uint8Array(await staffDownload.arrayBuffer())).toEqual(bytes);

    setAuth({ token: 'tok_people', sessionKey: 'hr' });
    const hrDownload = await fetch(`${base}/people/u_priya/documents/${doc.id}/file`, {
      headers: auth,
    });
    expect(hrDownload.status).toBe(200);
    expect(new Uint8Array(await hrDownload.arrayBuffer())).toEqual(bytes);
  });

  it('refuses files on non-document requests and empty files', async () => {
    const headers = {
      ...auth,
      'content-type': 'application/octet-stream',
      'x-file-name': encodeURIComponent('note.txt'),
      'x-file-type': 'text/plain',
    };
    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const wrongKind = await fetch(`${base}/people/change-requests/req_seed_1/file`, {
      method: 'PUT',
      headers,
      body: new Uint8Array([1, 2, 3]),
    });
    expect(wrongKind.status).toBe(422);
    expect((await wrongKind.json()).code).toBe('invalid_kind');

    const created = await (
      await fetch(`${base}/people/change-requests`, {
        method: 'POST',
        headers: { ...auth, 'content-type': 'application/json' },
        body: JSON.stringify({ kind: 'document', payload: { name: 'Empty file' } }),
      })
    ).json();
    const empty = await fetch(`${base}/people/change-requests/${created.request.id}/file`, {
      method: 'PUT',
      headers,
      body: new Uint8Array(),
    });
    expect(empty.status).toBe(422);
    expect((await empty.json()).code).toBe('file_required');
  });

  it('lets HR attach and replace a file on an employee document', async () => {
    setAuth({ token: 'tok_people', sessionKey: 'hr' });
    const jsonHeaders = { ...auth, 'content-type': 'application/json' };
    const created = await (
      await fetch(`${base}/people/u_priya/documents`, {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify({ name: 'HR scan', category: 'identity' }),
      })
    ).json();
    const docId = created.document.id;

    const first = new TextEncoder().encode('%PDF first');
    const attached = await fetch(`${base}/people/u_priya/documents/${docId}/file`, {
      method: 'PUT',
      headers: {
        ...auth,
        'content-type': 'application/octet-stream',
        'x-file-name': encodeURIComponent('scan.pdf'),
        'x-file-type': 'application/pdf',
      },
      body: first,
    });
    expect(attached.status).toBe(200);
    expect((await attached.json()).document.fileName).toBe('scan.pdf');

    const downloaded = await fetch(`${base}/people/u_priya/documents/${docId}/file`, {
      headers: auth,
    });
    expect(downloaded.status).toBe(200);
    expect(new Uint8Array(await downloaded.arrayBuffer())).toEqual(first);

    const second = new TextEncoder().encode('%PDF second version');
    const replaced = await fetch(`${base}/people/u_priya/documents/${docId}/file`, {
      method: 'PUT',
      headers: {
        ...auth,
        'content-type': 'application/octet-stream',
        'x-file-name': encodeURIComponent('scan-v2.pdf'),
        'x-file-type': 'application/pdf',
      },
      body: second,
    });
    expect(replaced.status).toBe(200);
    expect((await replaced.json()).document.fileName).toBe('scan-v2.pdf');

    const profile = await (await fetch(`${base}/people/u_priya`, { headers: auth })).json();
    const row = profile.person.documents.find((doc) => doc.id === docId);
    expect(row.fileName).toBe('scan-v2.pdf');
    expect(row.fileSize).toBe(second.length);

    setAuth({ token: 'tok_people', sessionKey: 'staff' });
    const forbidden = await fetch(`${base}/people/u_priya/documents/${docId}/file`, {
      method: 'PUT',
      headers: {
        ...auth,
        'content-type': 'application/octet-stream',
        'x-file-name': 'nope.pdf',
        'x-file-type': 'application/pdf',
      },
      body: first,
    });
    expect(forbidden.status).toBe(403);
  });
});
