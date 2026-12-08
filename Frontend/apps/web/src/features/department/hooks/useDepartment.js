import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  fetchDepartment,
  fetchDepartmentAttendance,
  fetchDepartmentCoverage,
  fetchDepartmentMembers,
  fetchDepartmentSchedule,
  updateDepartment,
} from '../api.js';
import { departmentKeys } from '../keys.js';
import { useSession } from '../../../hooks/useSession.js';
import { useManagerDashboard, useOrgDashboard } from '../../dashboard/hooks/useDashboard.js';

/**
 * Which department this session lands on: a manager is placed in one by the
 * manager board; HR and the owner open the org's first department. Nobody else
 * holds `team.manage`, so no other role mounts the pages that call this.
 */
export function useDepartmentScope() {
  const { principal } = useSession();
  const isManager = principal?.role === 'manager';
  const mgr = useManagerDashboard({ enabled: isManager });
  const org = useOrgDashboard({ enabled: principal?.role === 'hr' || principal?.role === 'owner' });

  return {
    id: isManager ? (mgr.board?.department?.id ?? null) : (org.board?.departments?.[0]?.id ?? null),
    isLoading: isManager ? mgr.isLoading : org.isLoading,
    error: isManager ? mgr.error : org.error,
  };
}

export function useDepartment(id) {
  const query = useQuery({
    queryKey: departmentKeys.detail(id),
    queryFn: () => fetchDepartment(id),
    enabled: Boolean(id),
    staleTime: 30_000,
  });
  return {
    department: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useDepartmentMembers(id) {
  const query = useQuery({
    queryKey: departmentKeys.members(id),
    queryFn: () => fetchDepartmentMembers(id),
    enabled: Boolean(id),
    staleTime: 30_000,
  });
  return {
    rows: query.data?.rows ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

/** The register for one day; a new date is a new query, not a cache patch. */
export function useDepartmentAttendance(id, date) {
  const query = useQuery({
    queryKey: departmentKeys.attendance(id, date),
    queryFn: () => fetchDepartmentAttendance(id, date),
    enabled: Boolean(id && date),
    staleTime: 30_000,
  });
  return {
    register: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

/** Leave coverage over a fixed window, starting today. */
export function useDepartmentCoverage(id, { from, days = 14 }) {
  const query = useQuery({
    queryKey: departmentKeys.coverage(id, from, days),
    queryFn: () => fetchDepartmentCoverage(id, { from, days }),
    enabled: Boolean(id),
    staleTime: 30_000,
  });
  return {
    coverage: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

/** The roster for the week ahead, starting on the given day. */
export function useDepartmentSchedule(id, from) {
  const query = useQuery({
    queryKey: departmentKeys.schedule(id, from),
    queryFn: () => fetchDepartmentSchedule(id, from),
    enabled: Boolean(id),
    staleTime: 30_000,
  });
  return {
    schedule: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

/** Saves an edit; the record and the roster both re-read the server's answer. */
export function useUpdateDepartment(id, { onSuccess, onError } = {}) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch) => updateDepartment(id, patch),
    onSuccess: (department) => {
      queryClient.invalidateQueries({ queryKey: departmentKeys.detail(id) });
      queryClient.invalidateQueries({ queryKey: departmentKeys.members(id) });
      onSuccess?.(department);
    },
    onError: (error) => onError?.(error),
  });
}
