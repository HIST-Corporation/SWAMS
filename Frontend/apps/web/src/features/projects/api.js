import { api } from '../../lib/apiClient.js';

/**
 * Projects API (Section 5: components never call fetch). The server scopes
 * every read and write to the session's department, so no client-side filter
 * is trusted. Each write answers with the whole project payload.
 */

/** The portfolio rows this session may see. */
export async function fetchProjects() {
  return (await api.get('/projects')).data.rows;
}

/** One project with its milestones and risks. */
export async function fetchProject(id) {
  return (await api.get(`/projects/${encodeURIComponent(id)}`)).data.project;
}

/** Create a project; a manager's lands in their own department. */
export async function createProject(input) {
  return (await api.post('/projects', input)).data.project;
}

/** Resolve or reopen one milestone. */
export async function setMilestoneStatus({ projectId, milestoneId, status }) {
  return (
    await api.patch(
      `/projects/${encodeURIComponent(projectId)}/milestones/${encodeURIComponent(milestoneId)}`,
      { status },
    )
  ).data.project;
}
