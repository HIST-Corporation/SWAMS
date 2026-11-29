// PUBLIC API — the only file other features may import (Section 6.2 rule 1).
//
// Only what another feature actually renders lives here (the dashboard
// HomePage uses PunchCard, the week panel reads history, "Needs you" reads
// corrections, and the team workload page reads the team board). This feature's
// own pages are reached by the router via `routes/index.jsx`, and its internals
// import their concrete modules directly.
export { PunchCard } from './components/PunchCard.jsx';
export {
  useAttendanceHistory,
  useCorrections,
  useAttendanceToday,
  useTeamAttendance,
} from './hooks/useAttendance.js';
export { CorrectionQueue } from './components/CorrectionQueue.jsx';
