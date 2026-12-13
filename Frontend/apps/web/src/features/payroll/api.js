import { api } from '../../lib/apiClient.js';

export async function fetchPayPeriods() {
  return (await api.get('/payroll/periods')).data;
}

export async function fetchPayRun({ periodId } = {}) {
  return (await api.get('/payroll/run', { params: { periodId } })).data;
}

export async function createPayRun({ periodId }) {
  return (await api.post('/payroll/run', { periodId })).data;
}

export async function transitionPayRun({ action, note, confirm }) {
  return (await api.post('/payroll/run/transition', { action, note, confirm })).data;
}

export async function resolvePayException(exceptionId) {
  return (await api.post(`/payroll/run/exceptions/${exceptionId}`)).data;
}

export async function fetchSalaryStructures() {
  return (await api.get('/payroll/structures')).data;
}

export async function createSalaryStructure(input) {
  return (await api.post('/payroll/structures', input)).data;
}

export async function updateSalaryStructure({ id, ...input }) {
  return (await api.patch(`/payroll/structures/${id}`, input)).data;
}

export async function fetchCompensation({ scope = 'self' } = {}) {
  return (await api.get('/payroll/compensation', { params: { scope } })).data;
}

export async function fetchPayslips({ scope = 'self' } = {}) {
  return (await api.get('/payroll/payslips', { params: { scope } })).data;
}

export async function fetchPayslip(payslipId) {
  return (await api.get(`/payroll/payslips/${payslipId}`)).data;
}

export async function fetchStaff({ scope = 'org' } = {}) {
  return (await api.get('/payroll/staff', { params: { scope } })).data;
}

export async function updateStaffPayment(userId, input) {
  return (await api.patch(`/payroll/staff/${userId}`, input)).data;
}

export async function payPayslip(payslipId, input) {
  return (await api.patch(`/payroll/payslips/${payslipId}/pay`, input)).data;
}

export async function payPayslipsToBank({ periodId, paymentReference }) {
  return (await api.post('/payroll/payslips/pay-to-bank', { periodId, paymentReference })).data;
}

export async function fetchPayrollReport({ type }) {
  return (await api.get('/payroll/reports', { params: { type } })).data;
}

export async function fetchPayrollSettings() {
  return (await api.get('/payroll/settings')).data;
}

export async function savePayrollSettings(input) {
  return (await api.patch('/payroll/settings', input)).data;
}
