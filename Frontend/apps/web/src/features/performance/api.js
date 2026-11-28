import { api } from '../../lib/apiClient.js';

export async function fetchPerformance() {
  return (await api.get('/performance')).data;
}

export async function createCycle(input) {
  return (await api.post('/performance/cycles', input)).data;
}

export async function updateCycle({ id, status }) {
  return (await api.patch(`/performance/cycles/${id}`, { status })).data;
}

export async function createGoal(input) {
  return (await api.post('/performance/goals', input)).data;
}

export async function updateGoal({ id, ...input }) {
  return (await api.patch(`/performance/goals/${id}`, input)).data;
}

export async function createReview(input) {
  return (await api.post('/performance/reviews', input)).data;
}

export async function cancelReview({ id, reason }) {
  return (await api.patch(`/performance/reviews/${id}`, { status: 'cancelled', reason })).data;
}
