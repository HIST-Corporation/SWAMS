// PUBLIC API — the only file other features may import (Section 6.2 rule 1).
export { HomePage } from './pages/HomePage.jsx';
export { dashboardKeys } from './hooks/keys.js';
// Org-wide panels and hooks the executive workspace reuses, so both screens
// read ONE payload and can never state different numbers.
export { useOrgDashboard, useOwnerDashboard } from './hooks/useDashboard.js';
export { OrgTrendChart } from './components/OrgTrendChart.jsx';
export { BenchmarkTable } from './components/BenchmarkTable.jsx';
export { TodayMeetings } from './components/TodayMeetings.jsx';
export { buildOrgSnapshotCsv } from './utils/orgSnapshot.js';
