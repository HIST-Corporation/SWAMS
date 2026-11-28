import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createCandidate,
  createJob,
  fetchCandidates,
  fetchInterviews,
  fetchJobs,
  moveCandidate,
  scheduleInterview,
  updateInterview,
  updateJob,
} from '../api.js';

export const recruitmentKeys = {
  all: ['recruitment'],
  jobs: () => ['recruitment', 'jobs'],
  candidates: (filters = {}) => ['recruitment', 'candidates', filters],
  interviews: () => ['recruitment', 'interviews'],
};

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: recruitmentKeys.all });
    // A hire changes the employee directory and dashboard headcount too.
    queryClient.invalidateQueries({ queryKey: ['people'] });
    queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };
}

export function useJobs({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: recruitmentKeys.jobs(),
    queryFn: fetchJobs,
    enabled,
    staleTime: 60_000,
  });
  return {
    rows: query.data?.rows ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useCandidates({ jobId } = {}, { enabled = true } = {}) {
  const query = useQuery({
    queryKey: recruitmentKeys.candidates({ jobId }),
    queryFn: () => fetchCandidates({ jobId }),
    enabled,
    staleTime: 30_000,
  });
  return {
    rows: query.data?.rows ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useInterviews({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: recruitmentKeys.interviews(),
    queryFn: fetchInterviews,
    enabled,
    staleTime: 30_000,
  });
  return {
    rows: query.data?.rows ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useCreateJob() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: createJob, onSuccess: invalidate });
}

export function useUpdateJob() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: updateJob, onSuccess: invalidate });
}

export function useCreateCandidate() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: createCandidate, onSuccess: invalidate });
}

export function useMoveCandidate() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: moveCandidate, onSuccess: invalidate });
}

export function useScheduleInterview() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: scheduleInterview, onSuccess: invalidate });
}

export function useUpdateInterview() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: updateInterview, onSuccess: invalidate });
}
