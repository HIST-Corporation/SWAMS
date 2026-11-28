/**
 * Employee records (MOCK ONLY) — the one place an employee is defined.
 *
 * The people directory, the employee profile, recruitment's hire hand-off and
 * the dashboard headcount all read this module through `peopleStore.js`, so a
 * new hire is one record rather than a second disconnected array. Everyone
 * listed here is also a roster person: the ids are shared with attendance,
 * leave and payroll fixtures (Section 7.6 — one screen never invents a person
 * another screen has never heard of).
 *
 * Compensation is deliberately NOT stored here: the payroll feature owns salary
 * data and the profile reads it through the payroll API, which enforces
 * `payroll.manage` on the server side of the mock. Never duplicate a salary.
 */
import { ROSTER, initialsOf } from './roster.js';

/** Org structure the directory filters on. */
export const PEOPLE_DEPARTMENTS = [
  'executive',
  'hr',
  'engineering',
  'design',
  'marketing',
  'finance',
  'support',
];

export const PEOPLE_TEAMS = [
  'Leadership',
  'People Ops',
  'Frontend',
  'Backend',
  'QA',
  'DevOps',
  'Design',
  'Marketing',
  'Finance',
  'Support',
];

/** Team assignment per roster department (one team per person in the demo org). */
const TEAM_BY_ID = {
  u_aarav: 'Leadership',
  u_sarah: 'People Ops',
  u_sita: 'People Ops',
  u_ramesh: 'Backend',
  u_anita: 'Frontend',
  u_priya: 'Frontend',
  u_james: 'Backend',
  u_prakash: 'Backend',
  u_tina: 'QA',
  u_sunita: 'QA',
  u_raj: 'DevOps',
  u_bibek: 'DevOps',
  u_aarati: 'Design',
  u_nabin: 'Marketing',
  u_kiran: 'Finance',
  u_anisha: 'Support',
};

/** Employment facts that are not part of the roster's display copy. */
const EMPLOYMENT = {
  u_aarav: { type: 'full_time', status: 'active', joinDate: '2021-01-04', managerId: null },
  u_sarah: { type: 'full_time', status: 'active', joinDate: '2021-03-15', managerId: 'u_aarav' },
  u_sita: { type: 'full_time', status: 'active', joinDate: '2023-06-01', managerId: 'u_sarah' },
  u_ramesh: { type: 'full_time', status: 'active', joinDate: '2021-08-16', managerId: 'u_aarav' },
  u_anita: { type: 'full_time', status: 'active', joinDate: '2022-02-01', managerId: 'u_ramesh' },
  u_priya: { type: 'full_time', status: 'active', joinDate: '2023-07-16', managerId: 'u_anita' },
  u_james: { type: 'full_time', status: 'active', joinDate: '2021-11-01', managerId: 'u_ramesh' },
  u_prakash: { type: 'contract', status: 'active', joinDate: '2024-08-01', managerId: 'u_ramesh' },
  u_tina: { type: 'full_time', status: 'active', joinDate: '2022-09-16', managerId: 'u_ramesh' },
  u_sunita: { type: 'probation', status: 'on_leave', joinDate: '2026-09-16', managerId: 'u_ramesh' },
  u_raj: { type: 'full_time', status: 'active', joinDate: '2021-10-16', managerId: 'u_ramesh' },
  u_bibek: { type: 'full_time', status: 'notice', joinDate: '2024-04-01', managerId: 'u_raj' },
  u_aarati: { type: 'full_time', status: 'active', joinDate: '2022-05-02', managerId: 'u_aarav' },
  u_nabin: { type: 'contract', status: 'active', joinDate: '2023-01-09', managerId: 'u_aarav' },
  u_kiran: { type: 'full_time', status: 'active', joinDate: '2022-12-01', managerId: 'u_aarav' },
  u_anisha: { type: 'intern', status: 'active', joinDate: '2026-07-01', managerId: 'u_sarah' },
};

/** Contact details — sample only, never real personal data. */
const CONTACT = {
  u_aarav: { phone: '+977 98-4100-1001', address: 'Baneshwor, Kathmandu' },
  u_sarah: { phone: '+977 98-4100-1002', address: 'Baneshwor, Kathmandu' },
  u_sita: { phone: '+977 98-4100-1003', address: 'Patan, Lalitpur' },
  u_ramesh: { phone: '+977 98-4100-1004', address: 'Baneshwor, Kathmandu' },
  u_anita: { phone: '+977 98-4100-1005', address: 'Patan, Lalitpur' },
  u_priya: { phone: '+977 98-4100-1006', address: 'Koteshwor, Kathmandu' },
  u_james: { phone: '+977 98-4100-1007', address: 'Lakeside, Pokhara' },
  u_prakash: { phone: '+977 98-4100-1008', address: 'Lakeside, Pokhara' },
  u_tina: { phone: '+977 98-4100-1009', address: 'Baneshwor, Kathmandu' },
  u_sunita: { phone: '+977 98-4100-1010', address: 'Bhaktapur' },
  u_raj: { phone: '+977 98-4100-1011', address: 'Lakeside, Pokhara' },
  u_bibek: { phone: '+977 98-4100-1012', address: 'Patan, Lalitpur' },
  u_aarati: { phone: '+977 98-4100-1013', address: 'Baneshwor, Kathmandu' },
  u_nabin: { phone: '+977 98-4100-1014', address: 'Patan, Lalitpur' },
  u_kiran: { phone: '+977 98-4100-1015', address: 'Baneshwor, Kathmandu' },
  u_anisha: { phone: '+977 98-4100-1016', address: 'Lakeside, Pokhara' },
};

/** Create the employeeId deterministically from roster order: HD-001 … */
const EMPLOYEE_IDS = Object.fromEntries(
  ROSTER.map((person, index) => [person.id, `HD-${String(index + 1).padStart(3, '0')}`]),
);

/** One document per person at most in the seed; more are added through the UI. */
const DOCUMENTS = {
  u_sarah: [
    {
      id: 'doc_1',
      name: 'Employment contract 2021',
      category: 'contract',
      uploadedAt: '2021-03-15',
      expiresAt: null,
      storage: 'metadata_only',
    },
    {
      id: 'doc_2',
      name: 'PAN registration',
      category: 'identity',
      uploadedAt: '2021-03-20',
      expiresAt: '2027-03-20',
      storage: 'metadata_only',
    },
  ],
  u_priya: [
    {
      id: 'doc_3',
      name: 'Employment contract 2023',
      category: 'contract',
      uploadedAt: '2023-07-16',
      expiresAt: null,
      storage: 'metadata_only',
    },
  ],
  u_sunita: [
    {
      id: 'doc_4',
      name: 'Probation agreement',
      category: 'contract',
      uploadedAt: '2026-09-16',
      expiresAt: '2027-03-16',
      storage: 'metadata_only',
    },
  ],
};

/** Lifecycle trail — joining, confirmation, revision. */
function historyFor(person) {
  const employment = EMPLOYMENT[person.id];
  const rows = [
    {
      id: `${person.id}_joined`,
      date: employment.joinDate,
      type: 'joined',
      summaryKey: 'joinedOrg',
      actor: 'Sarah Mitchell',
    },
  ];
  if (employment.type === 'probation') {
    rows.push({
      id: `${person.id}_probation`,
      date: employment.joinDate,
      type: 'probation',
      summaryKey: 'probationStarted',
      actor: 'Sarah Mitchell',
    });
  }
  if (person.id === 'u_bibek') {
    rows.push({
      id: 'u_bibek_notice',
      date: '2026-10-01',
      type: 'notice',
      summaryKey: 'noticePeriod',
      actor: 'Sarah Mitchell',
    });
  }
  return rows;
}

/** The full record, including the restricted sections the API filters per role. */
export const PEOPLE_SEED = ROSTER.map((person) => {
  const employment = EMPLOYMENT[person.id];
  const contact = CONTACT[person.id];
  return {
    id: person.id,
    employeeId: EMPLOYEE_IDS[person.id],
    name: person.name,
    initials: initialsOf(person.name),
    email: `${person.name.split(' ')[0].toLowerCase()}@swams.com`,
    phone: contact.phone,
    address: contact.address,
    dept: person.dept,
    team: TEAM_BY_ID[person.id],
    designationKey: person.jobKey,
    site: person.site,
    employmentType: employment.type,
    status: employment.status,
    joinDate: employment.joinDate,
    managerId: employment.managerId,
    personal: {
      dateOfBirth: null,
      citizenshipNo: `***-***-${1000 + ROSTER.indexOf(person)}`,
      panNo: `60${100000 + ROSTER.indexOf(person)}`,
      emergencyName: 'Sample contact',
      emergencyPhone: '+977 98-0000-0000',
    },
    documents: (DOCUMENTS[person.id] ?? []).map((doc) => ({ ...doc })),
    history: historyFor(person),
    notes: [],
  };
});

/** Summary row for lists — restricted fields never leave the server. */
export function toSummary(person) {
  return {
    id: person.id,
    employeeId: person.employeeId,
    name: person.name,
    initials: person.initials,
    email: person.email,
    dept: person.dept,
    team: person.team,
    designationKey: person.designationKey,
    site: person.site,
    employmentType: person.employmentType,
    status: person.status,
    joinDate: person.joinDate,
    managerId: person.managerId,
  };
}
