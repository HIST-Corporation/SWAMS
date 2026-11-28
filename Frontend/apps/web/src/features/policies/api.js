import { api } from '../../lib/apiClient.js';

export async function fetchPolicies() {
  return (await api.get('/policies')).data;
}

export async function createPolicy(input) {
  return (await api.post('/policies', input)).data;
}

export async function updatePolicy({ id, ...input }) {
  return (await api.patch(`/policies/${id}`, input)).data;
}

export async function createTemplate(input) {
  return (await api.post('/policies/templates', input)).data;
}
