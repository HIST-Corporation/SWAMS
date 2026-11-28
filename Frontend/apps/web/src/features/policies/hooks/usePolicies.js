import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createPolicy, createTemplate, fetchPolicies, updatePolicy } from '../api.js';

export const policyKeys = {
  all: ['policies'],
};

export function usePolicies({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: policyKeys.all,
    queryFn: fetchPolicies,
    enabled,
    staleTime: 30_000,
  });
  return {
    policies: query.data?.policies ?? [],
    templates: query.data?.templates ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: policyKeys.all });
}

export function useCreatePolicy() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: createPolicy, onSuccess: invalidate });
}

export function useUpdatePolicy() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: updatePolicy, onSuccess: invalidate });
}

export function useCreateTemplate() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: createTemplate, onSuccess: invalidate });
}
