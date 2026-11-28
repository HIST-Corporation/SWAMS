import { api } from '../../lib/apiClient.js';

export async function fetchJobs() {
  return (await api.get('/recruitment/jobs')).data;
}

export async function createJob(input) {
  return (await api.post('/recruitment/jobs', input)).data;
}

export async function updateJob({ id, ...input }) {
  return (await api.patch(`/recruitment/jobs/${id}`, input)).data;
}

export async function fetchCandidates({ jobId } = {}) {
  return (await api.get('/recruitment/candidates', { params: { jobId } })).data;
}

export async function createCandidate(input) {
  return (await api.post('/recruitment/candidates', input)).data;
}

/** Moving to `hired` creates the employee through the server, not the client. */
export async function moveCandidate({ id, stage, note }) {
  return (await api.post(`/recruitment/candidates/${id}/stage`, { stage, note })).data;
}

export async function fetchInterviews() {
  return (await api.get('/recruitment/interviews')).data;
}

export async function scheduleInterview(input) {
  return (await api.post('/recruitment/interviews', input)).data;
}

export async function updateInterview({ id, status }) {
  return (await api.patch(`/recruitment/interviews/${id}`, { status })).data;
}
