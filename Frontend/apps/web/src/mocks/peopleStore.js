/**
 * Mutable employee store for the mock layer (MOCK ONLY).
 *
 * One store serves the people directory, recruitment's hire hand-off and the
 * dashboard headcount, so creating a person updates every screen that counts
 * people. Mutations are deliberate and recorded as lifecycle history — nothing
 * is silently deleted (offboarding archives a record and keeps its history).
 *
 * Tests call `resetPeopleStore()` between contracts.
 */
import { CHECKLIST_TEMPLATES, CHECKLIST_TYPES } from './checklists.js';
import { PEOPLE_SEED, toSummary } from './people.js';
import { ROSTER } from './roster.js';
import { COMPENSATION, SALARY_HISTORY } from '../features/payroll/mocks/fixtures.js';

const clone = (value) => JSON.parse(JSON.stringify(value));
const PERSONAL_KEYS = ['dateOfBirth', 'citizenshipNo', 'panNo', 'emergencyName', 'emergencyPhone'];
const emptyPersonal = () => ({
  dateOfBirth: null,
  citizenshipNo: '',
  panNo: '',
  emergencyName: '',
  emergencyPhone: '',
});

let employees = clone(PEOPLE_SEED);
let sequence = employees.length;
let activity = [];
let checklists = [];
let checklistSequence = 0;

/** Pending request from a staff member to HR (the demo seed). */
const SEED_REQUESTS = [
  {
    id: 'req_seed_1',
    employeeId: 'u_priya',
    kind: 'salary',
    payload: { basic: 76000 },
    note: 'Annual review discussion with my lead.',
    fileName: null,
    fileMime: null,
    fileSize: null,
    status: 'pending',
    reviewNote: null,
    reviewedById: null,
    reviewedAt: null,
    createdAt: '2026-12-14T09:00:00.000Z',
  },
];
let requests = clone(SEED_REQUESTS);

/** File bytes live outside the rows so cloning rows never touches binary data. */
const requestFiles = new Map();
const documentFiles = new Map();

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const FILE_TYPES = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]);

/** Reset to the seed (tests only). */
export function resetPeopleStore() {
  employees = clone(PEOPLE_SEED);
  sequence = employees.length;
  activity = [];
  checklists = [];
  checklistSequence = 0;
  requests = clone(SEED_REQUESTS);
  requestFiles.clear();
  documentFiles.clear();
  seedChecklists();
}

const TODAY = () => new Date().toISOString().slice(0, 10);

function addDays(iso, days) {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function makeChecklist(person, type, { startDate, source, doneKeys = [], actor }) {
  checklistSequence += 1;
  const items = CHECKLIST_TEMPLATES[type].map((item) => {
    const done = doneKeys.includes(item.key);
    return {
      key: item.key,
      category: item.category,
      owner: item.owner,
      dueDate: addDays(startDate, item.dueInDays),
      done,
      doneAt: done ? startDate : null,
      doneBy: done ? (actor?.name ?? 'System') : null,
    };
  });
  const complete = items.every((item) => item.done);
  return {
    id: `chk_${checklistSequence}_${person.id}`,
    personId: person.id,
    type,
    startDate,
    source,
    status: complete ? 'complete' : 'in_progress',
    startedAt: new Date().toISOString(),
    completedAt: complete ? new Date().toISOString() : null,
    items,
  };
}

/**
 * Seed the register: two joiners still owe paperwork, and the employee on
 * notice has an offboarding checklist under way. Tenured onboarding is closed,
 * so the register opens on what is actually outstanding.
 */
const SEED_CHECKLISTS = {
  u_anisha: {
    type: 'onboarding',
    done: [
      'contractSigned',
      'identityDocuments',
      'payrollDetails',
      'itAccounts',
      'seatAndAsset',
      'policyAcknowledgement',
    ],
  },
  u_sunita: {
    type: 'onboarding',
    done: ['contractSigned', 'identityDocuments', 'itAccounts', 'teamIntroduction'],
  },
  u_bibek: {
    type: 'offboarding',
    startDate: '2026-11-16',
    source: 'notice',
    done: ['resignationAcknowledged', 'handoverPlan'],
  },
};

function seedChecklists() {
  const actor = { name: 'Sarah Mitchell' };
  for (const person of employees) {
    const seed = SEED_CHECKLISTS[person.id];
    if (seed) {
      checklists.push(
        makeChecklist(person, seed.type, {
          startDate: seed.startDate ?? person.joinDate,
          source: seed.source ?? 'joined',
          doneKeys: seed.done,
          actor,
        }),
      );
      continue;
    }
    checklists.push(
      makeChecklist(person, 'onboarding', {
        startDate: person.joinDate,
        source: 'joined',
        doneKeys: CHECKLIST_TEMPLATES.onboarding.map((item) => item.key),
        actor,
      }),
    );
  }
}

function checklistCounts(checklist) {
  const today = TODAY();
  const done = checklist.items.filter((item) => item.done).length;
  const overdue = checklist.items.filter((item) => !item.done && item.dueDate < today).length;
  return { done, total: checklist.items.length, outstanding: checklist.items.length - done, overdue };
}

/** One checklist with the employee summary and the counts a register row shows. */
function toChecklistRow(checklist) {
  const person = employees.find((row) => row.id === checklist.personId);
  return {
    ...clone(checklist),
    ...checklistCounts(checklist),
    person: { id: person.id, employeeId: person.employeeId, name: person.name },
  };
}

/** Register rows, newest lifecycle first and the most overdue on top. */
export function listChecklists({ type, status } = {}) {
  return checklists
    .filter((row) => (!type || row.type === type) && (!status || status === 'all' || row.status === status))
    .map(toChecklistRow)
    .sort((a, b) => {
      if (a.status !== b.status) return a.status === 'in_progress' ? -1 : 1;
      if (b.overdue !== a.overdue) return b.overdue - a.overdue;
      return a.person.name.localeCompare(b.person.name);
    });
}

export function getPersonChecklists(personId) {
  return checklists
    .filter((row) => row.personId === personId)
    .map(toChecklistRow)
    .sort((a, b) => String(b.startedAt).localeCompare(String(a.startedAt)));
}

/**
 * Start a checklist for one employee. A lifecycle event starts one at most
 * once, so an in-progress checklist of the same type is a conflict rather than
 * a second register.
 */
export function startChecklist(personId, type, { startDate, source } = {}, actor) {
  if (!CHECKLIST_TYPES.includes(type)) return { error: 'invalid_type' };
  const person = employees.find((row) => row.id === personId);
  if (!person) return { error: 'not_found' };
  const active = checklists.find(
    (row) => row.personId === personId && row.type === type && row.status === 'in_progress',
  );
  if (active) return { error: 'already_started' };
  const start = /^\d{4}-\d{2}-\d{2}$/.test(startDate ?? '') ? startDate : TODAY();
  const checklist = makeChecklist(person, type, { startDate: start, source: source ?? 'manual', actor });
  checklists.unshift(checklist);
  record(person, { type: 'checklist', summaryKey: 'checklistStarted', checklistType: type }, actor);
  return { checklist: toChecklistRow(checklist) };
}

/** Tick or reopen one item; the last tick closes the checklist. */
export function toggleChecklistItem(checklistId, itemKey, { done } = {}, actor) {
  const checklist = checklists.find((row) => row.id === checklistId);
  if (!checklist) return { error: 'not_found' };
  if (checklist.status !== 'in_progress') return { error: 'checklist_closed' };
  const item = checklist.items.find((row) => row.key === itemKey);
  if (!item) return { error: 'item_not_found' };
  if (Boolean(done) === item.done) return { error: 'no_change' };
  const person = employees.find((row) => row.id === checklist.personId);
  if (!person) return { error: 'not_found' };

  item.done = Boolean(done);
  item.doneAt = item.done ? TODAY() : null;
  item.doneBy = item.done ? (actor?.name ?? 'System') : null;
  record(
    person,
    {
      type: 'checklist',
      summaryKey: item.done ? 'checklistItemDone' : 'checklistItemReopened',
      itemKey,
      checklistType: checklist.type,
    },
    actor,
  );

  if (checklist.items.every((row) => row.done)) {
    checklist.status = 'complete';
    checklist.completedAt = new Date().toISOString();
    record(
      person,
      { type: 'checklist', summaryKey: 'checklistCompleted', checklistType: checklist.type },
      actor,
    );
  }
  return { checklist: toChecklistRow(checklist) };
}

/** A notice period withdrawn leaves its offboarding checklist cancelled, never deleted. */
function cancelChecklist(personId, type, actor) {
  const person = employees.find((row) => row.id === personId);
  if (!person) return;
  let cancelled = 0;
  for (const checklist of checklists) {
    if (checklist.personId === personId && checklist.type === type && checklist.status === 'in_progress') {
      checklist.status = 'cancelled';
      checklist.completedAt = null;
      cancelled += 1;
    }
  }
  if (cancelled > 0) {
    record(person, { type: 'checklist', summaryKey: 'checklistCancelled', checklistType: type }, actor);
  }
}

/** Every employee summary, filtered the way the directory asks. */
export function listPeople({ q, dept, team, status, type, designation } = {}) {
  const query = (q ?? '').trim().toLowerCase();
  return employees
    .filter((person) => {
      if (dept && person.dept !== dept) return false;
      if (team && person.team !== team) return false;
      if (status && person.status !== status) return false;
      if (type && person.employmentType !== type) return false;
      if (designation && person.designationKey !== designation) return false;
      if (!query) return true;
      return (
        person.name.toLowerCase().includes(query) ||
        person.employeeId.toLowerCase().includes(query) ||
        person.email.toLowerCase().includes(query)
      );
    })
    .map(toSummary)
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function getPerson(id) {
  const row = employees.find((person) => person.id === id);
  return row ? clone(row) : null;
}

/** People whose status counts as employed (headcount, payroll eligibility). */
export function employeeCount() {
  return employees.filter((person) => person.status !== 'former' && person.status !== 'archived')
    .length;
}

export function storeActivity() {
  return activity.map((row) => ({ ...row }));
}

/** Every document with its owning employee, for the documents workspace. */
export function listDocuments({ category } = {}) {
  return employees
    .flatMap((person) =>
      person.documents.map((doc) => ({
        ...doc,
        employee: { id: person.id, name: person.name, employeeId: person.employeeId },
      })),
    )
    .filter((doc) => !category || doc.category === category)
    .sort((a, b) => String(b.uploadedAt).localeCompare(String(a.uploadedAt)));
}

function record(person, entry, actor) {
  person.history.unshift({
    id: `${person.id}_${Math.random().toString(36).slice(2, 8)}`,
    date: new Date().toISOString().slice(0, 10),
    actor: actor?.name ?? 'System',
    ...entry,
  });
  activity.unshift({
    id: `act_${Math.random().toString(36).slice(2, 8)}`,
    employeeId: person.id,
    employeeName: person.name,
    at: new Date().toISOString(),
    actor: actor?.name ?? 'System',
    ...entry,
  });
}

export function createPerson(input, actor) {
  sequence += 1;
  const person = {
    id: `u_new_${sequence}`,
    employeeId: input.employeeId || `HD-${String(sequence).padStart(3, '0')}`,
    name: input.name.trim(),
    initials: input.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toUpperCase(),
    email: input.email.trim().toLowerCase(),
    dept: input.dept,
    team: input.team ?? '',
    designationKey: input.designationKey,
    site: input.site ?? '',
    employmentType: input.employmentType ?? 'full_time',
    status: input.status ?? 'active',
    joinDate: input.joinDate,
    managerId: input.managerId || null,
    phone: null,
    address: null,
    personal: emptyPersonal(),
    documents: [],
    history: [],
    notes: [],
  };
  employees.unshift(person);
  record(person, { type: 'joined', summaryKey: 'joinedOrg' }, actor);
  startChecklist(
    person.id,
    'onboarding',
    { startDate: person.joinDate, source: input.checklistSource ?? 'joined' },
    actor,
  );
  return clone(person);
}

export function updatePerson(id, patch, actor) {
  const person = employees.find((row) => row.id === id);
  if (!person) return null;
  const allowed = [
    'name',
    'email',
    'dept',
    'team',
    'designationKey',
    'site',
    'employmentType',
    'managerId',
  ];
  const changes = {};
  for (const key of allowed) {
    if (patch[key] !== undefined && patch[key] !== person[key]) {
      changes[key] = patch[key];
      person[key] = patch[key];
    }
  }
  for (const key of ['phone', 'address']) {
    if (patch[key] === undefined) continue;
    const value = typeof patch[key] === 'string' ? patch[key].trim() || null : null;
    if (value !== (person[key] ?? null)) {
      changes[key] = value;
      person[key] = value;
    }
  }
  if (patch.personal && typeof patch.personal === 'object' && !Array.isArray(patch.personal)) {
    const personalChanges = {};
    person.personal = person.personal ?? emptyPersonal();
    for (const key of PERSONAL_KEYS) {
      if (patch.personal[key] === undefined) continue;
      const raw = typeof patch.personal[key] === 'string' ? patch.personal[key].trim() : '';
      const value = key === 'dateOfBirth' ? raw || null : raw;
      if (value !== person.personal[key]) {
        personalChanges[key] = value;
        person.personal[key] = value;
      }
    }
    if (Object.keys(personalChanges).length > 0) changes.personal = personalChanges;
  }
  if (Object.keys(changes).length > 0) {
    record(person, { type: 'updated', summaryKey: 'recordUpdated', changes }, actor);
  }
  return clone(person);
}

const STATUS_TRANSITIONS = {
  active: ['on_leave', 'notice', 'former', 'archived'],
  on_leave: ['active', 'notice', 'former'],
  notice: ['former', 'active'],
  former: ['archived', 'active'],
  archived: [],
};

export function changePersonStatus(id, { status, reason, effectiveDate }, actor) {
  const person = employees.find((row) => row.id === id);
  if (!person) return { error: 'not_found' };
  if (!STATUS_TRANSITIONS[person.status]?.includes(status)) {
    return { error: 'invalid_transition' };
  }
  const previous = person.status;
  person.status = status;
  const effective = effectiveDate ?? TODAY();
  record(
    person,
    {
      type: 'status',
      summaryKey: 'statusChanged',
      from: previous,
      to: status,
      reason: reason ?? null,
      effectiveDate: effective,
    },
    actor,
  );
  // The lifecycle drives the register: notice starts offboarding, returning to
  // active cancels the checklist it started.
  if (status === 'notice') {
    startChecklist(person.id, 'offboarding', { startDate: effective, source: 'notice' }, actor);
  }
  if (status === 'active' && previous === 'notice') {
    cancelChecklist(person.id, 'offboarding', actor);
  }
  return { person: clone(person) };
}

function employeeSummary(employeeId) {
  const person = employees.find((row) => row.id === employeeId);
  if (!person) return { id: employeeId, name: '', initials: '', employeeNo: '' };
  return {
    id: person.id,
    name: person.name,
    initials: person.initials,
    employeeNo: person.employeeId,
  };
}

function requestRow(row) {
  return { ...clone(row), employee: employeeSummary(row.employeeId) };
}

/** Shared file checks for staff request uploads and HR document files. */
function validateUpload({ fileName, fileMime, fileData }) {
  const name = typeof fileName === 'string' ? fileName.trim().slice(0, 200) : '';
  if (!name) return { error: 'file_name_required' };
  const mime = String(fileMime || 'application/octet-stream').toLowerCase();
  if (!FILE_TYPES.has(mime)) return { error: 'invalid_file_type' };
  const bytes = fileData instanceof Uint8Array ? fileData : new Uint8Array(fileData ?? []);
  if (bytes.length === 0) return { error: 'file_required' };
  if (bytes.length > MAX_FILE_BYTES) return { error: 'file_too_large' };
  return { name, mime, bytes };
}

/** Attach file bytes and metadata to a pending document request (owner only). */
export function attachRequestFile(requestId, employeeId, upload) {
  const request = requests.find((row) => row.id === requestId);
  if (!request || request.employeeId !== employeeId) return { error: 'not_found' };
  if (request.kind !== 'document') return { error: 'invalid_kind' };
  if (request.status !== 'pending') return { error: 'conflict' };
  const clean = validateUpload(upload);
  if (clean.error) return clean;
  request.fileName = clean.name;
  request.fileMime = clean.mime;
  request.fileSize = clean.bytes.length;
  requestFiles.set(request.id, new Uint8Array(clean.bytes));
  return { request: requestRow(request) };
}

/** HR attaches or replaces the file on an employee document. */
export function attachDocumentFile(personId, documentId, upload, actor) {
  const person = employees.find((row) => row.id === personId);
  const doc = person?.documents.find((row) => row.id === documentId);
  if (!doc) return { error: 'not_found' };
  const clean = validateUpload(upload);
  if (clean.error) return clean;
  doc.fileName = clean.name;
  doc.fileMime = clean.mime;
  doc.fileSize = clean.bytes.length;
  doc.storage = 'file';
  documentFiles.set(doc.id, new Uint8Array(clean.bytes));
  recordActivity(person, { type: 'document', summaryKey: 'documentUpdated', name: doc.name }, actor);
  return { document: clone(doc) };
}

/** The attached file of one request, for its owner or HR. */
export function getRequestFile(requestId, { userId, canManage }) {
  const request = requests.find((row) => row.id === requestId);
  if (!request) return { error: 'not_found' };
  if (request.employeeId !== userId && !canManage) return { error: 'forbidden' };
  const bytes = requestFiles.get(request.id);
  if (!request.fileName || !bytes) return { error: 'file_not_found' };
  return {
    fileName: request.fileName,
    fileMime: request.fileMime,
    fileData: bytes,
  };
}

/** One stored employee document file, for HR or the employee themselves. */
export function getDocumentFile(personId, documentId, { userId, canManage }) {
  const person = employees.find((row) => row.id === personId);
  const doc = person?.documents.find((row) => row.id === documentId);
  if (!doc) return { error: 'not_found' };
  if (personId !== userId && !canManage) return { error: 'forbidden' };
  const bytes = documentFiles.get(doc.id);
  if (!doc.fileName || !bytes) return { error: 'file_not_found' };
  return { fileName: doc.fileName, fileMime: doc.fileMime, fileData: bytes };
}

/** The signed-in employee's own record, current salary, documents and requests. */
export function getMyRecord(employeeId) {
  const person = employees.find((row) => row.id === employeeId);
  if (!person) return null;
  const roster = ROSTER.find((row) => row.id === employeeId);
  const comp = COMPENSATION.filter((row) => row.employee.id === employeeId).sort((a, b) =>
    b.effectiveFrom.localeCompare(a.effectiveFrom),
  )[0];
  return {
    person: {
      id: person.id,
      name: person.name,
      initials: person.initials,
      email: person.email,
      employeeNo: person.employeeId,
      jobTitle: person.designationKey,
      joinDate: person.joinDate,
      bankAccount: roster?.bankAccount ?? null,
      paymentMethod: 'bank_transfer',
      phone: person.phone ?? null,
      address: person.address ?? null,
      dept: person.dept ?? null,
      team: person.team ?? null,
      designationKey: person.designationKey ?? null,
      site: person.site ?? null,
      employmentType: person.employmentType ?? null,
      status: person.status ?? null,
      managerId: person.managerId ?? null,
      personal: {
        dateOfBirth: person.personal?.dateOfBirth ?? null,
        citizenshipNo: person.personal?.citizenshipNo ?? '',
        panNo: person.personal?.panNo ?? '',
        emergencyName: person.personal?.emergencyName ?? '',
        emergencyPhone: person.personal?.emergencyPhone ?? '',
      },
    },
    compensation: comp ? { basic: comp.basic, effectiveFrom: comp.effectiveFrom } : null,
    documents: person.documents.map(
      ({ id, name, category, uploadedAt, expiresAt, fileName, fileMime, fileSize }) => ({
        id,
        name,
        category,
        uploadedAt,
        expiresAt,
        fileName: fileName ?? null,
        fileMime: fileMime ?? null,
        fileSize: fileSize ?? null,
      }),
    ),
    requests: requests.filter((row) => row.employeeId === employeeId).map(requestRow),
  };
}

export function listRequests({ scope = 'self', userId, status } = {}) {
  return requests
    .filter((row) => (scope === 'org' || row.employeeId === userId) && (!status || row.status === status))
    .slice()
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map(requestRow);
}

/** Staff ask HR for a change; nothing is edited directly. */
export function createRequest(employeeId, { kind, payload, note }, actor) {
  if (!employees.some((row) => row.id === employeeId)) return { error: 'not_found' };
  if (!['salary', 'bank_account', 'document', 'personal'].includes(kind)) {
    return { error: 'validation_failed' };
  }
  const clean = {};
  if (kind === 'salary') {
    if (!Number.isInteger(payload?.basic) || payload.basic <= 0 || payload.basic > 10000000) {
      return { error: 'validation_failed' };
    }
    clean.basic = payload.basic;
  } else if (kind === 'bank_account') {
    const value = typeof payload?.bankAccount === 'string' ? payload.bankAccount.trim() : '';
    if (!value) return { error: 'validation_failed' };
    clean.bankAccount = value;
  } else if (kind === 'personal') {
    const phone = typeof payload?.phone === 'string' ? payload.phone.trim() : '';
    const address = typeof payload?.address === 'string' ? payload.address.trim() : '';
    const dateOfBirth = typeof payload?.dateOfBirth === 'string' ? payload.dateOfBirth.trim() : null;
    const citizenshipNo = typeof payload?.citizenshipNo === 'string' ? payload.citizenshipNo.trim() : '';
    const panNo = typeof payload?.panNo === 'string' ? payload.panNo.trim() : '';
    const emergencyName = typeof payload?.emergencyName === 'string' ? payload.emergencyName.trim() : '';
    const emergencyPhone = typeof payload?.emergencyPhone === 'string' ? payload.emergencyPhone.trim() : '';
    if (!phone && !address && !dateOfBirth && !citizenshipNo && !panNo && !emergencyName && !emergencyPhone) {
      return { error: 'validation_failed' };
    }
    clean.phone = phone || null;
    clean.address = address || null;
    clean.dateOfBirth = dateOfBirth;
    clean.citizenshipNo = citizenshipNo;
    clean.panNo = panNo;
    clean.emergencyName = emergencyName;
    clean.emergencyPhone = emergencyPhone;
  } else {
    const name = typeof payload?.name === 'string' ? payload.name.trim() : '';
    if (!name) return { error: 'validation_failed' };
    const expiresAt = payload?.expiresAt || null;
    if (expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(expiresAt)) return { error: 'validation_failed' };
    const categories = ['contract', 'identity', 'certificate', 'policy', 'other'];
    clean.name = name;
    clean.category = categories.includes(payload?.category) ? payload.category : 'other';
    clean.expiresAt = expiresAt;
  }
  const row = {
    id: `req_${Math.random().toString(36).slice(2, 8)}`,
    employeeId,
    kind,
    payload: clean,
    note: note?.trim() || null,
    fileName: null,
    fileMime: null,
    fileSize: null,
    status: 'pending',
    reviewNote: null,
    reviewedById: null,
    reviewedAt: null,
    createdAt: new Date().toISOString(),
  };
  requests.unshift(row);
  recordActivity(employees.find((p) => p.id === employeeId), { type: 'request', summaryKey: 'requestCreated', kind }, actor);
  return { request: requestRow(row) };
}

/** Apply an approved request to the same stores HR edits by hand. */
function applyRequest(request, actor) {
  const { employeeId, payload } = request;
  if (request.kind === 'salary') {
    const basic = payload.basic;
    const current = COMPENSATION.filter((row) => row.employee.id === employeeId).sort((a, b) =>
      b.effectiveFrom.localeCompare(a.effectiveFrom),
    )[0];
    if (current) {
      if (current.basic !== basic) {
        SALARY_HISTORY.push({
          id: `sh_${Math.random().toString(36).slice(2, 8)}`,
          employeeId,
          from: String(current.basic),
          to: String(basic),
          reason: request.note || 'Approved staff request',
          createdAt: new Date().toISOString(),
        });
        current.basic = basic;
      }
    } else {
      const person = employees.find((row) => row.id === employeeId);
      COMPENSATION.push({
        employee: { id: person.id, name: person.name, initials: person.initials },
        structureId: 'st_standard',
        payGroupId: 'pg_monthly',
        basic,
        effectiveFrom: new Date().toISOString().slice(0, 10),
      });
      SALARY_HISTORY.push({
        id: `sh_${Math.random().toString(36).slice(2, 8)}`,
        employeeId,
        from: '0',
        to: String(basic),
        reason: request.note || 'Approved staff request',
        createdAt: new Date().toISOString(),
      });
    }
  } else if (request.kind === 'bank_account') {
    const rosterRow = ROSTER.find((row) => row.id === employeeId);
    if (rosterRow) rosterRow.bankAccount = payload.bankAccount;
  } else if (request.kind === 'document') {
    const bytes = requestFiles.get(request.id);
    addDocument(
      employeeId,
      {
        ...payload,
        fileName: request.fileName ?? null,
        fileMime: request.fileMime ?? null,
        fileSize: request.fileSize ?? null,
        fileData: bytes ?? null,
      },
      actor,
    );
  } else if (request.kind === 'personal') {
    const person = employees.find((row) => row.id === employeeId);
    if (person) {
      if (payload.phone !== undefined) person.phone = payload.phone ?? null;
      if (payload.address !== undefined) person.address = payload.address ?? null;
      if (payload.dateOfBirth !== undefined)
        person.personal.dateOfBirth = payload.dateOfBirth ?? null;
      if (payload.citizenshipNo !== undefined)
        person.personal.citizenshipNo = payload.citizenshipNo ?? '';
      if (payload.panNo !== undefined) person.personal.panNo = payload.panNo ?? '';
      if (payload.emergencyName !== undefined)
        person.personal.emergencyName = payload.emergencyName ?? '';
      if (payload.emergencyPhone !== undefined)
        person.personal.emergencyPhone = payload.emergencyPhone ?? '';
    }
  }
}

export function decideRequest(id, { decision, note }, actor) {
  const request = requests.find((row) => row.id === id);
  if (!request) return { error: 'not_found' };
  if (request.status !== 'pending') return { error: 'conflict' };
  if (decision === 'approve') applyRequest(request, actor);
  request.status = decision === 'approve' ? 'approved' : 'rejected';
  request.reviewNote = note?.trim() || null;
  request.reviewedById = actor?.id ?? null;
  request.reviewedAt = new Date().toISOString();
  return { request: requestRow(request) };
}

export function updateDocument(personId, documentId, patch, actor) {
  const person = employees.find((row) => row.id === personId);
  const doc = person?.documents.find((row) => row.id === documentId);
  if (!doc) return { error: 'not_found' };
  if (patch.name !== undefined) {
    if (typeof patch.name !== 'string' || !patch.name.trim()) return { error: 'name_required' };
    doc.name = patch.name.trim();
  }
  if (patch.category !== undefined) {
    const categories = ['contract', 'identity', 'certificate', 'policy', 'other'];
    if (!categories.includes(patch.category)) return { error: 'invalid_category' };
    doc.category = patch.category;
  }
  if (patch.expiresAt !== undefined) {
    if (patch.expiresAt && !/^\d{4}-\d{2}-\d{2}$/.test(patch.expiresAt)) {
      return { error: 'invalid_expires_at' };
    }
    doc.expiresAt = patch.expiresAt || null;
  }
  recordActivity(person, { type: 'document', summaryKey: 'documentUpdated', name: doc.name }, actor);
  return { document: { ...doc } };
}

export function deleteDocument(personId, documentId, actor) {
  const person = employees.find((row) => row.id === personId);
  if (!person) return { error: 'not_found' };
  const index = person.documents.findIndex((row) => row.id === documentId);
  if (index === -1) return { error: 'not_found' };
  const [removed] = person.documents.splice(index, 1);
  documentFiles.delete(removed.id);
  recordActivity(person, { type: 'document', summaryKey: 'documentRemoved', name: removed.name }, actor);
  return { deleted: true };
}

export function addDocument(id, doc, actor) {
  const person = employees.find((row) => row.id === id);
  if (!person) return null;
  const stored = {
    id: `doc_${Math.random().toString(36).slice(2, 8)}`,
    name: doc.name,
    category: doc.category ?? 'other',
    uploadedAt: new Date().toISOString().slice(0, 10),
    expiresAt: doc.expiresAt || null,
    fileName: doc.fileName ?? null,
    fileMime: doc.fileMime ?? null,
    fileSize: doc.fileSize ?? null,
    // Seeded and HR-added rows have metadata only; staff requests carry a file.
    storage: doc.fileName ? 'file' : 'metadata_only',
  };
  if (doc.fileName && doc.fileData) {
    documentFiles.set(stored.id, new Uint8Array(doc.fileData));
  }
  person.documents.unshift(stored);
  recordActivity(person, { type: 'document', summaryKey: 'documentAdded', name: doc.name }, actor);
  return stored;
}

function recordActivity(person, entry, actor) {
  record(person, entry, actor);
}

/** Recruitment → employment hand-off. */
export function hireCandidate(candidate, actor) {
  return createPerson(
    {
      name: candidate.name,
      email: candidate.email,
      dept: candidate.dept,
      team: candidate.team ?? '',
      designationKey: candidate.designationKey ?? 'frontend',
      site: candidate.site ?? 'Baneshwor',
      employmentType: candidate.employmentType ?? 'full_time',
      status: 'active',
      joinDate: candidate.joinDate ?? new Date().toISOString().slice(0, 10),
      managerId: candidate.managerId ?? null,
      checklistSource: 'recruitment',
    },
    actor,
  );
}

export function emailTaken(email) {
  const value = email.trim().toLowerCase();
  return employees.some((person) => person.email === value);
}

// The first import of the store is the seeded organisation.
seedChecklists();
