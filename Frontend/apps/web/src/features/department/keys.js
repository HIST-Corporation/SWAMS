/** Query keys for the department screens (Section 5: one key per resource). */
export const departmentKeys = {
  all: ['departments'],
  detail: (id) => ['departments', id],
  members: (id) => ['departments', id, 'members'],
  attendance: (id, date) => ['departments', id, 'attendance', date],
  coverage: (id, from, days) => ['departments', id, 'coverage', from, days],
  schedule: (id, from) => ['departments', id, 'schedule', from],
};
