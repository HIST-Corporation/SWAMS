import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createPayRun,
  createSalaryStructure,
  fetchCompensation,
  fetchPayPeriods,
  fetchPayRun,
  fetchPayrollReport,
  fetchPayrollSettings,
  fetchPayslip,
  fetchPayslips,
  fetchSalaryStructures,
  fetchStaff,
  payPayslip,
  payPayslipsToBank,
  resolvePayException,
  savePayrollSettings,
  transitionPayRun,
  updateSalaryStructure,
  updateStaffPayment,
} from '../api.js';

export const payrollKeys = {
  all: ['payroll'],
  periods: () => ['payroll', 'periods'],
  run: (periodId) => ['payroll', 'run', periodId ?? 'current'],
  structures: () => ['payroll', 'structures'],
  compensation: (scope) => ['payroll', 'compensation', scope],
  payslips: (scope) => ['payroll', 'payslips', scope],
  payslip: (id) => ['payroll', 'payslip', id],
  report: (type) => ['payroll', 'report', type],
  settings: () => ['payroll', 'settings'],
};

function useInvalidateRun() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({ queryKey: ['payroll', 'run'] });
    queryClient.invalidateQueries({ queryKey: ['payroll', 'payslips'] });
    queryClient.invalidateQueries({ queryKey: ['payroll', 'report'] });
  };
}

export function usePayPeriods() {
  const query = useQuery({
    queryKey: payrollKeys.periods(),
    queryFn: fetchPayPeriods,
    staleTime: 10 * 60_000,
  });
  return { rows: query.data?.rows ?? [], isLoading: query.isLoading, error: query.error };
}

export function usePayRun(periodId) {
  const query = useQuery({
    queryKey: payrollKeys.run(periodId),
    queryFn: () => fetchPayRun({ periodId }),
    staleTime: 15_000,
  });
  return {
    run: query.data?.run ?? null,
    history: query.data?.history ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function usePayrollSettings({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: payrollKeys.settings(),
    queryFn: fetchPayrollSettings,
    enabled,
    staleTime: 60_000,
  });
  return { settings: query.data?.settings ?? null, isLoading: query.isLoading, error: query.error };
}

export function useCompensation({ scope = 'self', enabled = true } = {}) {
  const query = useQuery({
    queryKey: payrollKeys.compensation(scope),
    queryFn: () => fetchCompensation({ scope }),
    enabled,
    staleTime: 60_000,
  });
  return {
    rows: query.data?.rows ?? [],
    history: query.data?.history ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function usePayslips({ scope = 'self', enabled = true } = {}) {
  const query = useQuery({
    queryKey: payrollKeys.payslips(scope),
    queryFn: () => fetchPayslips({ scope }),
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

export function useOrgCompensation({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: payrollKeys.compensation('org'),
    queryFn: () => fetchCompensation({ scope: 'org' }),
    enabled,
    staleTime: 60_000,
  });
  return {
    rows: query.data?.rows ?? [],
    history: query.data?.history ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function useOrgPayslips({ enabled = true } = {}) {
  const query = useQuery({
    queryKey: payrollKeys.payslips('org'),
    queryFn: () => fetchPayslips({ scope: 'org' }),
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

export function useStaff({ scope = 'org', enabled = true } = {}) {
  const query = useQuery({
    queryKey: payrollKeys.all.concat(['staff', scope]),
    queryFn: () => fetchStaff({ scope }),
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

export function usePayslip(id, { enabled = true } = {}) {
  const query = useQuery({
    queryKey: payrollKeys.payslip(id),
    queryFn: () => fetchPayslip(id),
    enabled: enabled && Boolean(id),
  });
  return {
    payslip: query.data?.payslip ?? null,
    isLoading: query.isLoading,
    error: query.error,
  };
}

export function usePayPayslip() {
  const invalidate = useInvalidateRun();
  return useMutation({
    mutationFn: ({ id, input }) => payPayslip(id, input),
    onSuccess: invalidate,
  });
}

export function usePayToBank() {
  const invalidate = useInvalidateRun();
  return useMutation({
    mutationFn: payPayslipsToBank,
    onSuccess: invalidate,
  });
}

export function useUpdateStaffPayment() {
  const invalidate = useInvalidateRun();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, input }) => updateStaffPayment(id, input),
    onSuccess: () => {
      invalidate();
      // The salary column and the dialog both read the staff directory.
      queryClient.invalidateQueries({ queryKey: payrollKeys.all.concat(['staff']) });
      // A salary change adds a history row the pay-details dialog shows.
      queryClient.invalidateQueries({ queryKey: payrollKeys.all.concat(['compensation']) });
    },
  });
}

export function useStructures() {
  const query = useQuery({
    queryKey: payrollKeys.structures(),
    queryFn: fetchSalaryStructures,
    staleTime: 60_000,
  });
  return {
    rows: query.data?.rows ?? [],
    components: query.data?.components ?? [],
    isLoading: query.isLoading,
    error: query.error,
    refetch: query.refetch,
  };
}

export function usePayrollReport(type) {
  const query = useQuery({
    queryKey: payrollKeys.report(type),
    queryFn: () => fetchPayrollReport({ type }),
    staleTime: 60_000,
  });
  return {
    report: query.data ?? null,
    isLoading: query.isLoading,
    error: query.error,
  };
}

export function useCreatePayRun() {
  const invalidate = useInvalidateRun();
  return useMutation({ mutationFn: createPayRun, onSuccess: invalidate });
}

export function useTransitionPayRun() {
  const invalidate = useInvalidateRun();
  return useMutation({ mutationFn: transitionPayRun, onSuccess: invalidate });
}

export function useResolveException() {
  const invalidate = useInvalidateRun();
  return useMutation({ mutationFn: resolvePayException, onSuccess: invalidate });
}

export function useCreateStructure() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: createSalaryStructure,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: payrollKeys.structures() }),
  });
}

export function useUpdateStructure() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: updateSalaryStructure,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: payrollKeys.structures() }),
  });
}

export function useSavePayrollSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: savePayrollSettings,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: payrollKeys.settings() }),
  });
}
