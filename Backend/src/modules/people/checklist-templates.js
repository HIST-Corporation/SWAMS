// @ts-check
/**
 * Onboarding and offboarding templates — one source for the seed and for
 * starting a checklist, so a checklist created today carries the same items a
 * seeded one does. Due dates are day offsets from the checklist's start date.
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

/** YYYY-MM-DD `days` after `iso`. @param {string} iso @param {number} days */
export const addDays = (iso, days) => {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
};
