import { api } from '../../lib/apiClient.js';

/** One department record — the server decides whether this session may read it. */
export async function fetchDepartment(id) {
  return (await api.get(`/departments/${id}`)).data.department;
}

/** The department's people, with today's presence and open task load. */
export async function fetchDepartmentMembers(id) {
  return (await api.get(`/departments/${id}/members`)).data;
}

/** Rename, describe or hand the department to a manager. */
export async function updateDepartment(id, patch) {
  return (await api.patch(`/departments/${id}`, patch)).data.department;
}
