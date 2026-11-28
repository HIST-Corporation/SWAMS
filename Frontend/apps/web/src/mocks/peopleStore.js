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

const clone = (value) => JSON.parse(JSON.stringify(value));

let employees = clone(PEOPLE_SEED);
let sequence = employees.length;
let activity = [];
let checklists = [];
let checklistSequence = 0;

/** Reset to the seed (tests only). */
export function resetPeopleStore() {
  employees = clone(PEOPLE_SEED);
  sequence = employees.length;
  activity = [];
  checklists = [];
  checklistSequence = 0;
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
    phone: input.phone?.trim() ?? '',
    address: input.address?.trim() ?? '',
    dept: input.dept,
    team: input.team ?? '',
    designationKey: input.designationKey,
    site: input.site ?? '',
    employmentType: input.employmentType ?? 'full_time',
    status: input.status ?? 'active',
    joinDate: input.joinDate,
    managerId: input.managerId || null,
    personal: {
      dateOfBirth: null,
      citizenshipNo: '',
      panNo: '',
      emergencyName: '',
      emergencyPhone: '',
    },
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
    'phone',
    'address',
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

export function addDocument(id, doc, actor) {
  const person = employees.find((row) => row.id === id);
  if (!person) return null;
  const stored = {
    id: `doc_${Math.random().toString(36).slice(2, 8)}`,
    name: doc.name,
    category: doc.category ?? 'other',
    uploadedAt: new Date().toISOString().slice(0, 10),
    expiresAt: doc.expiresAt || null,
    // The API stores metadata only. The UI repeats that honestly.
    storage: 'metadata_only',
  };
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
      phone: candidate.phone,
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
