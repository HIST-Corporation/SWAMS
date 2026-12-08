import { api } from '../../lib/apiClient.js';

/** The org's working week, as day keys (`sun` … `sat`). */
export async function fetchWorkweek() {
  return (await api.get('/attendance/workweek')).data;
}

/** Replaces the working week; the server stores it in week order. */
export async function saveWorkweek(workdays) {
  return (await api.patch('/attendance/workweek', { workdays })).data;
}
