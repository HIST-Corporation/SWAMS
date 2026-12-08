import { api } from '../../lib/apiClient.js';

/** One department record — the server decides whether this session may read it. */
export async function fetchDepartment(id) {
  return (await api.get(`/departments/${id}`)).data.department;
}

/** The department's people, with today's presence and open task load. */
export async function fetchDepartmentMembers(id) {
  return (await api.get(`/departments/${id}/members`)).data;
}

/** One day's register for the department (read-only; the server scopes it). */
export async function fetchDepartmentAttendance(id, date) {
  return (await api.get(`/departments/${id}/attendance`, { params: date ? { date } : {} })).data;
}

/** Approved and pending leave across a window, date by date. */
export async function fetchDepartmentCoverage(id, { from, days } = {}) {
  return (
    await api.get(`/departments/${id}/coverage`, {
      params: { ...(from ? { from } : {}), ...(days ? { days } : {}) },
    })
  ).data;
}

/** The department's roster for the week ahead. */
export async function fetchDepartmentSchedule(id, from) {
  return (await api.get(`/departments/${id}/schedule`, { params: from ? { from } : {} })).data;
}

/** Rename, describe or hand the department to a manager. */
export async function updateDepartment(id, patch) {
  return (await api.patch(`/departments/${id}`, patch)).data.department;
}
