import { api } from '../../lib/apiClient.js';

/** Employee directory (MOCK-first; contract shapes follow the people fixture). */
export async function fetchPeopleMeta() {
  return (await api.get('/people/meta')).data;
}

/** @param {{q?: string, dept?: string, team?: string, status?: string, type?: string}} params */
export async function fetchPeople(params = {}) {
  return (await api.get('/people', { params })).data;
}

/** One employee with the sections this session may read. */
export async function fetchPerson(id) {
  return (await api.get(`/people/${id}`)).data;
}

/** The document register — metadata only (no file bytes exist yet). */
export async function fetchDocuments({ category } = {}) {
  return (await api.get('/people/documents', { params: { category } })).data;
}

export async function createPerson(input) {
  return (await api.post('/people', input)).data;
}

export async function updatePerson({ id, ...input }) {
  return (await api.patch(`/people/${id}`, input)).data;
}

/** A fresh one-time password link; older unused links stop working. */
export async function createSetupLink(id) {
  return (await api.post(`/people/${id}/setup-link`)).data;
}

/** A lifecycle transition — never a delete. */
export async function changePersonStatus({ id, status, reason, effectiveDate }) {
  return (await api.post(`/people/${id}/status`, { status, reason, effectiveDate })).data;
}

/** Document metadata only — the mock stores no file. */
export async function addPersonDocument({ id, ...doc }) {
  return (await api.post(`/people/${id}/documents`, doc)).data;
}

/** The onboarding and offboarding register (HR only). */
export async function fetchChecklists({ type, status } = {}) {
  return (await api.get('/people/checklists', { params: { type, status } })).data;
}

/** One employee's checklists, newest first. */
export async function fetchPersonChecklists(id) {
  return (await api.get(`/people/${id}/checklists`)).data;
}

/** Lifecycle events start checklists; HR can also start one explicitly. */
export async function startChecklist({ id, type, startDate }) {
  return (await api.post(`/people/${id}/checklists`, { type, startDate })).data;
}

export async function toggleChecklistItem({ checklistId, itemKey, done }) {
  return (await api.patch(`/people/checklists/${checklistId}/items/${itemKey}`, { done })).data;
}
