import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createProject, fetchProject, fetchProjects, setMilestoneStatus } from '../api.js';
import { projectKeys } from '../keys.js';

/** The portfolio. */
export function useProjects() {
  const query = useQuery({
    queryKey: projectKeys.all,
    queryFn: fetchProjects,
    staleTime: 30_000,
  });
  return {
    rows: query.data ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

/** One project's overview. */
export function useProject(id) {
  const query = useQuery({
    queryKey: projectKeys.detail(id),
    queryFn: () => fetchProject(id),
    enabled: Boolean(id),
    staleTime: 30_000,
  });
  return {
    project: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

/** Create a project and refresh the portfolio from the server's answer. */
export function useCreateProject({ onSuccess, onError } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createProject,
    onSuccess: (project) => {
      queryClient.setQueryData(projectKeys.all, (old) => (old ? [...old, project] : old));
      queryClient.invalidateQueries({ queryKey: projectKeys.all });
      onSuccess?.(project);
    },
    onError: (error) => onError?.(error),
  });
}

/** Resolve or reopen a milestone; the record the server returns is the truth. */
export function useSetMilestone({ projectId, onSuccess, onError } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (variables) => setMilestoneStatus({ projectId, ...variables }),
    onSuccess: (project) => {
      queryClient.setQueryData(projectKeys.detail(projectId), project);
      queryClient.invalidateQueries({ queryKey: projectKeys.all });
      onSuccess?.(project);
    },
    onError: (error) => onError?.(error),
  });
}
