import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  cancelReview,
  createCycle,
  createGoal,
  createReview,
  fetchPerformance,
  updateCycle,
  updateGoal,
} from '../api.js';

export const performanceKeys = {
  all: ['performance'],
};

export function usePerformance({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: performanceKeys.all,
    queryFn: fetchPerformance,
    enabled,
    staleTime: 30_000,
  });
  return {
    cycles: query.data?.cycles ?? [],
    goals: query.data?.goals ?? [],
    reviews: query.data?.reviews ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: performanceKeys.all });
}

export function useCreateCycle() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: createCycle, onSuccess: invalidate });
}

export function useUpdateCycle() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: updateCycle, onSuccess: invalidate });
}

export function useCreateGoal() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: createGoal, onSuccess: invalidate });
}

export function useUpdateGoal() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: updateGoal, onSuccess: invalidate });
}

export function useCreateReview() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: createReview, onSuccess: invalidate });
}

export function useCancelReview() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: cancelReview, onSuccess: invalidate });
}
