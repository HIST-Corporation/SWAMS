import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  addPersonDocument,
  changePersonStatus,
  createPerson,
  createSetupLink,
  fetchChecklists,
  fetchDocuments,
  fetchPeople,
  fetchPeopleMeta,
  fetchPerson,
  fetchPersonChecklists,
  startChecklist,
  toggleChecklistItem,
  updatePerson,
} from '../api.js';

export const peopleKeys = {
  all: ['people'],
  list: (filters = {}) => ['people', 'list', filters],
  meta: () => ['people', 'meta'],
  detail: (id) => ['people', 'detail', id],
  documents: (filters = {}) => ['people', 'documents', filters],
  checklists: (filters = {}) => ['people', 'checklists', filters],
  personChecklists: (id) => ['people', 'checklists', 'person', id],
};

/** Every people mutation refreshes the directory, the profile and the dashboard count. */
function useInvalidatePeople() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: peopleKeys.all });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    queryClient.invalidateQueries({ queryKey: ['org'] });
  };
}

export function usePeopleMeta({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: peopleKeys.meta(),
    queryFn: fetchPeopleMeta,
    enabled,
    staleTime: 10 * 60_000,
  });
  return { ...query.data, isLoading: query.isLoading, error: query.error };
}

export function usePeople(filters = {}, { enabled = true } = {}) {
  const query = useQuery({
    queryKey: peopleKeys.list(filters),
    queryFn: () => fetchPeople(filters),
    enabled,
    staleTime: 30_000,
  });
  return {
    rows: query.data?.rows ?? [],
    total: query.data?.total ?? 0,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function usePerson(id, { enabled = true } = {}) {
  const query = useQuery({
    queryKey: peopleKeys.detail(id),
    queryFn: () => fetchPerson(id),
    enabled: enabled && Boolean(id),
    staleTime: 15_000,
  });
  return {
    person: query.data?.person ?? null,
    access: query.data?.access ?? null,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function usePersonDocuments(filters = {}, { enabled = true } = {}) {
  const query = useQuery({
    queryKey: peopleKeys.documents(filters),
    queryFn: () => fetchDocuments(filters),
    enabled,
    staleTime: 30_000,
  });
  return {
    rows: query.data?.rows ?? [],
    total: query.data?.total ?? 0,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useCreatePerson() {
  const invalidate = useInvalidatePeople();
  return useMutation({ mutationFn: createPerson, onSuccess: invalidate });
}

export function useUpdatePerson() {
  const invalidate = useInvalidatePeople();
  return useMutation({ mutationFn: updatePerson, onSuccess: invalidate });
}

export function useIssueSetupLink() {
  // No list or profile change: a new link only replaces the old one.
  return useMutation({ mutationFn: createSetupLink });
}

export function useChangePersonStatus() {
  const invalidate = useInvalidatePeople();
  return useMutation({ mutationFn: changePersonStatus, onSuccess: invalidate });
}

export function useAddPersonDocument() {
  const invalidate = useInvalidatePeople();
  return useMutation({ mutationFn: addPersonDocument, onSuccess: invalidate });
}

export function useChecklists(filters = {}, { enabled = true } = {}) {
  const query = useQuery({
    queryKey: peopleKeys.checklists(filters),
    queryFn: () => fetchChecklists(filters),
    enabled,
    staleTime: 15_000,
  });
  return {
    rows: query.data?.rows ?? [],
    total: query.data?.total ?? 0,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function usePersonChecklists(id, { enabled = true } = {}) {
  const query = useQuery({
    queryKey: peopleKeys.personChecklists(id),
    queryFn: () => fetchPersonChecklists(id),
    enabled: enabled && Boolean(id),
    staleTime: 15_000,
  });
  return {
    rows: query.data?.rows ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useStartChecklist() {
  const invalidate = useInvalidatePeople();
  return useMutation({ mutationFn: startChecklist, onSuccess: invalidate });
}

export function useToggleChecklistItem() {
  const invalidate = useInvalidatePeople();
  return useMutation({ mutationFn: toggleChecklistItem, onSuccess: invalidate });
}
