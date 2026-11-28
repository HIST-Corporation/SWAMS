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
import { PEOPLE_SEED, toSummary } from './people.js';

const clone = (value) => JSON.parse(JSON.stringify(value));

let employees = clone(PEOPLE_SEED);
let sequence = employees.length;
let activity = [];

/** Reset to the seed (tests only). */
export function resetPeopleStore() {
  employees = clone(PEOPLE_SEED);
  sequence = employees.length;
  activity = [];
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
  record(
    person,
    {
      type: 'status',
      summaryKey: 'statusChanged',
      from: previous,
      to: status,
      reason: reason ?? null,
      effectiveDate: effectiveDate ?? new Date().toISOString().slice(0, 10),
    },
    actor,
  );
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
    },
    actor,
  );
}

export function emailTaken(email) {
  const value = email.trim().toLowerCase();
  return employees.some((person) => person.email === value);
}
