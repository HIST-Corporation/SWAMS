import { api } from '../../lib/apiClient.js';

/** Largest file a staff document request may attach (matches the backend). */
export const MAX_DOCUMENT_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_FILE_TYPES = [
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
];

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

/** The document register — metadata plus file name when a file is attached. */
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

/** Document metadata added by HR (no file attached). */
export async function addPersonDocument({ id, ...doc }) {
  return (await api.post(`/people/${id}/documents`, doc)).data;
}

/** Edit one document's descriptive fields (HR). */
export async function updatePersonDocument({ id, documentId, ...patch }) {
  return (await api.patch(`/people/${id}/documents/${documentId}`, patch)).data;
}

/** Remove one document record (HR). */
export async function deletePersonDocument({ id, documentId }) {
  return (await api.delete(`/people/${id}/documents/${documentId}`)).data;
}

/** The signed-in employee's own record, salary, documents and requests. */
export async function fetchMyRecord() {
  return (await api.get('/people/me/record')).data;
}

/** Own requests by default; `scope: 'org'` lists every request for HR. */
export async function fetchChangeRequests({ scope, status } = {}) {
  return (await api.get('/people/change-requests', { params: { scope, status } })).data;
}

/** A staff member asks HR for a salary, bank account or document change. */
export async function createChangeRequest(input) {
  return (await api.post('/people/change-requests', input)).data;
}

/** HR approves or rejects one request. */
export async function decideChangeRequest({ id, decision, note }) {
  return (await api.post(`/people/change-requests/${id}/decision`, { decision, note })).data;
}

/** Attach the file bytes to a pending document request owned by the caller. */
export async function attachChangeRequestFile({ id, file }) {
  return (
    await api.put(`/people/change-requests/${id}/file`, file, {
      headers: {
        'Content-Type': 'application/octet-stream',
        'X-File-Name': encodeURIComponent(file.name),
        'X-File-Type': file.type || 'application/octet-stream',
      },
    })
  ).data;
}

/** The attached file of a change request as a Blob (owner or HR). */
export async function downloadChangeRequestFile(id) {
  return (await api.get(`/people/change-requests/${id}/file`, { responseType: 'blob' })).data;
}

/** A stored employee document file as a Blob (HR or the employee). */
export async function downloadPersonDocumentFile({ id, documentId }) {
  return (await api.get(`/people/${id}/documents/${documentId}/file`, { responseType: 'blob' }))
    .data;
}

/** Save a downloaded Blob through a temporary link. */
export function saveDownload(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName || 'document';
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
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
