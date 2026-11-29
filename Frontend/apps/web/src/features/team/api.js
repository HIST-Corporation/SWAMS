import { api } from '../../lib/apiClient.js';

/**
 * The team directory (Section 5: components never call fetch — hooks go
 * through here). The server decides the scope: a team lead gets their pod, a
 * reviewer the company roster.
 * @returns {Promise<{scope: 'team'|'organization', rows: Array<{id: string, name: string, initials: string, roleKey: string, dept: string, site: string, presence: string, status: string, tasks: number}>}>}
 */
export async function fetchTeamDirectory() {
  return (await api.get('/team')).data;
}
