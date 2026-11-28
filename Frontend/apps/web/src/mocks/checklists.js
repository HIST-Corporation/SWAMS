/**
 * Onboarding and offboarding checklist templates (MOCK ONLY).
 *
 * A checklist instance belongs to one employee and is created by the people
 * store, not by a page: joining, being hired from recruitment and moving to the
 * notice period all start the right register. `dueInDays` is an offset from the
 * employee's start date (join date for onboarding, notice effective date for
 * offboarding), and `owner` names the role that owes the item.
 */
export const CHECKLIST_TYPES = ['onboarding', 'offboarding'];

export const CHECKLIST_TEMPLATES = {
  onboarding: [
    { key: 'contractSigned', category: 'paperwork', owner: 'hr', dueInDays: -3 },
    { key: 'identityDocuments', category: 'paperwork', owner: 'hr', dueInDays: 1 },
    { key: 'payrollDetails', category: 'payroll', owner: 'finance', dueInDays: 3 },
    { key: 'itAccounts', category: 'access', owner: 'it', dueInDays: 0 },
    { key: 'seatAndAsset', category: 'access', owner: 'it', dueInDays: 0 },
    { key: 'policyAcknowledgement', category: 'paperwork', owner: 'employee', dueInDays: 3 },
    { key: 'teamIntroduction', category: 'culture', owner: 'manager', dueInDays: 1 },
    { key: 'probationGoals', category: 'culture', owner: 'manager', dueInDays: 14 },
    { key: 'probationReview', category: 'paperwork', owner: 'hr', dueInDays: 85 },
  ],
  offboarding: [
    { key: 'resignationAcknowledged', category: 'paperwork', owner: 'hr', dueInDays: 0 },
    { key: 'handoverPlan', category: 'handover', owner: 'manager', dueInDays: 3 },
    { key: 'knowledgeTransfer', category: 'handover', owner: 'manager', dueInDays: 10 },
    { key: 'assetReturn', category: 'access', owner: 'it', dueInDays: 14 },
    { key: 'accessRevoked', category: 'access', owner: 'it', dueInDays: 14 },
    { key: 'attendanceCleared', category: 'clearance', owner: 'hr', dueInDays: 12 },
    { key: 'leaveSettled', category: 'clearance', owner: 'hr', dueInDays: 14 },
    { key: 'finalPayroll', category: 'payroll', owner: 'finance', dueInDays: 14 },
    { key: 'exitInterview', category: 'culture', owner: 'hr', dueInDays: 10 },
  ],
};
