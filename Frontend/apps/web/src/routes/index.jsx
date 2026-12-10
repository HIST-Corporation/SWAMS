import { Skeleton } from '@swams/ui';
import { AppShell } from '../shell/AppShell.jsx';
import { RouteError } from '../app/error-boundary/RouteError.jsx';
import { RequireAuth } from '../app/RequireAuth.jsx';
import { RequirePermission } from '../app/RequirePermission.jsx';
import { RootRedirect } from '../app/RootRedirect.jsx';
import { NAV_ITEMS } from '../app/nav.config.js';
import { landingPath } from '../app/landing.js';

/**
 * Shown while the initial lazy chunk hydrates (Section 8.11: skeletons, not
 * spinners). Without it React Router renders nothing on first paint.
 */
function HydrateFallback() {
  return (
    <div className="mx-auto grid max-w-reading gap-6" role="status" aria-live="polite">
      <span className="sr-only">Loading…</span>
      <Skeleton className="h-8 w-64" />
      <Skeleton block className="h-40 rounded-card" />
      <div className="grid gap-4 md:grid-cols-2">
        <Skeleton block className="h-32 rounded-card" />
        <Skeleton block className="h-32 rounded-card" />
      </div>
    </div>
  );
}

const item = (id) => NAV_ITEMS.find((navItem) => navItem.id === id);
const dashboardItem = item('dashboard');
const executiveItem = item('executive');
const attendanceItem = item('attendance');
const leaveItem = item('leave');
const payrollItem = item('payroll');
const settingsItem = item('settings');
const auditItem = item('audit');
const reportsItem = item('reports');
const analyticsItem = item('analytics');
const tasksItem = item('tasks');
const readProjectsItem = {
  id: 'project-read',
  enabled: true,
  requires: { permission: 'projects.read', entitlement: 'tasks' },
};
const calendarItem = item('calendar');
const peopleItem = item('employee-directory');
const documentsItem = item('employee-documents');
const checklistsItem = item('employee-checklists');
const recruitmentItem = item('recruitment');
const performanceItem = item('performance');
const policiesItem = item('policies');
const hrReportsItem = item('hr-reports');
const teamWorkloadItem = item('team-workload');
const departmentItem = item('department');
const approvalsItem = item('approvals');

/** Org setup is an admin action (screen inventory: settings.manage, R2). */
const setupItem = { id: 'org-setup', enabled: true, requires: { permission: 'settings.manage' } };

/** The team attendance board is a manager/HR lens (slice 4): reviewers only. */
const teamBoardItem = {
  id: 'team-board',
  enabled: true,
  requires: { permission: 'attendance.approve', entitlement: 'attendance' },
};

/**
 * Route tree (Section 6): only route objects here — pages are lazy imports,
 * guards come from app/. Auth routes stand outside AppShell (no chrome);
 * everything else is behind RequireAuth (Section 7.3).
 */
export const routes = [
  {
    path: '/login',
    errorElement: <RouteError />,
    HydrateFallback,
    lazy: async () => {
      const { LoginPage } = await import('../features/auth/pages/LoginPage.jsx');
      return { Component: () => <LoginPage resolveLanding={landingPath} /> };
    },
  },
  // Dedicated demo sign-in URL (Section 13 parity row): the landing's "Try live
  // demo" actions open the sign-in page at its own path so a first-time visitor
  // lands on a demo-flavoured entry rather than the generic /login. Same screen,
  // separate URL — the session machine takes over from here (§7.3).
  {
    path: '/demo',
    errorElement: <RouteError />,
    HydrateFallback,
    lazy: async () => {
      const { LoginPage } = await import('../features/auth/pages/LoginPage.jsx');
      return { Component: () => <LoginPage resolveLanding={landingPath} /> };
    },
  },
  // Public marketing landing (Section 13 parity row): first visit lands here,
  // authenticated visits go straight to the dashboard.
  {
    path: '/landing',
    errorElement: <RouteError />,
    HydrateFallback,
    lazy: async () => {
      const { LandingPage } = await import('../features/marketing/pages/LandingPage.jsx');
      return { Component: LandingPage };
    },
  },
  // The root is the gate: landing for guests, dashboard for sessions.
  {
    path: '/',
    element: <RootRedirect />,
  },
  {
    path: '/setup',
    errorElement: <RouteError />,
    lazy: async () => {
      const { OrgSetupWizard } = await import('../features/onboarding/pages/OrgSetupWizard.jsx');
      return {
        Component: () => (
          <RequireAuth>
            <RequirePermission item={setupItem}>
              <OrgSetupWizard />
            </RequirePermission>
          </RequireAuth>
        ),
      };
    },
  },
  {
    path: '/',
    element: (
      <RequireAuth>
        <AppShell />
      </RequireAuth>
    ),
    errorElement: <RouteError />,
    HydrateFallback,
    children: [
      {
        path: 'dashboard',
        lazy: async () => {
          const { HomePage } = await import('../features/dashboard/pages/HomePage.jsx');
          return {
            Component: () => (
              <RequirePermission item={dashboardItem}>
                <HomePage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'executive',
        lazy: async () => {
          const { ExecutivePage } =
            await import('../features/executive/pages/ExecutivePage.jsx');
          return {
            Component: () => (
              <RequirePermission item={executiveItem}>
                <ExecutivePage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'attendance',
        lazy: async () => {
          const { TodayPage } = await import('../features/attendance/pages/TodayPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={attendanceItem}>
                <TodayPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'attendance/history',
        lazy: async () => {
          const { HistoryPage } = await import('../features/attendance/pages/HistoryPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={attendanceItem}>
                <HistoryPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'attendance/team',
        lazy: async () => {
          const { TeamBoardPage } = await import('../features/attendance/pages/TeamBoardPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={teamBoardItem}>
                <TeamBoardPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'attendance/corrections',
        lazy: async () => {
          const { CorrectionsPage } =
            await import('../features/attendance/pages/CorrectionsPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={attendanceItem}>
                <CorrectionsPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'approvals',
        lazy: async () => {
          const { ApprovalsPage } = await import('../features/approvals/pages/ApprovalsPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={approvalsItem}>
                <ApprovalsPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'people',
        lazy: async () => {
          const { PeopleDirectoryPage } = await import('../features/people/pages/PeopleDirectoryPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={peopleItem}>
                <PeopleDirectoryPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'people/documents',
        lazy: async () => {
          const { PeopleDocumentsPage } = await import('../features/people/pages/PeopleDocumentsPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={documentsItem}>
                <PeopleDocumentsPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'people/checklists',
        lazy: async () => {
          const { PeopleChecklistsPage } =
            await import('../features/people/pages/PeopleChecklistsPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={checklistsItem}>
                <PeopleChecklistsPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'people/:id',
        lazy: async () => {
          const { EmployeeProfilePage } = await import('../features/people/pages/EmployeeProfilePage.jsx');
          return {
            Component: () => (
              <RequirePermission item={peopleItem}>
                <EmployeeProfilePage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'recruitment',
        lazy: async () => {
          const { RecruitmentPage } = await import('../features/recruitment/pages/RecruitmentPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={recruitmentItem}>
                <RecruitmentPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'performance',
        lazy: async () => {
          const { PerformancePage } = await import('../features/performance/pages/PerformancePage.jsx');
          return {
            Component: () => (
              <RequirePermission item={performanceItem}>
                <PerformancePage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'policies',
        lazy: async () => {
          const { PoliciesPage } = await import('../features/policies/pages/PoliciesPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={policiesItem}>
                <PoliciesPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'leave',
        lazy: async () => {
          const { LeavePage } = await import('../features/leave/pages/LeavePage.jsx');
          return {
            Component: () => (
              <RequirePermission item={leaveItem}>
                <LeavePage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'payroll',
        lazy: async () => {
          const { PayrollPage } = await import('../features/payroll/pages/PayrollPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={payrollItem}>
                <PayrollPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'settings',
        lazy: async () => {
          const { SettingsPage } = await import('../features/settings/pages/SettingsPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={settingsItem}>
                <SettingsPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'audit',
        lazy: async () => {
          const { AuditPage } = await import('../features/audit/pages/AuditPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={auditItem}>
                <AuditPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'reports/hr',
        lazy: async () => {
          const { HrReportsPage } = await import('../features/reports/pages/HrReportsPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={hrReportsItem}>
                <HrReportsPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'reports',
        lazy: async () => {
          const { ReportsPage } = await import('../features/reports/pages/ReportsPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={reportsItem}>
                <ReportsPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'analytics',
        lazy: async () => {
          const { AnalyticsPage } = await import('../features/reports/pages/AnalyticsPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={analyticsItem}>
                <AnalyticsPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'work/tasks',
        lazy: async () => {
          const { TasksPage } = await import('../features/tasks/pages/TasksPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={tasksItem}>
                <TasksPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'work/projects',
        lazy: async () => {
          const { ProjectsPage } = await import('../features/projects/pages/ProjectsPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={readProjectsItem}>
                <ProjectsPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'work/projects/:id',
        lazy: async () => {
          const { ProjectPage } = await import('../features/projects/pages/ProjectPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={readProjectsItem}>
                <ProjectPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'calendar',
        lazy: async () => {
          const { CalendarPage } = await import('../features/calendar/pages/CalendarPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={calendarItem}>
                <CalendarPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'messages',
        lazy: async () => {
          const { MessagesPage } = await import('../features/messages/pages/MessagesPage.jsx');
          return { Component: MessagesPage };
        },
      },
      {
        path: 'meetings',
        lazy: async () => {
          const { MeetingsPage } = await import('../features/meetings/pages/MeetingsPage.jsx');
          return { Component: MeetingsPage };
        },
      },
      {
        path: 'video',
        lazy: async () => {
          const { VideoCallPage } = await import('../features/video/pages/VideoCallPage.jsx');
          return { Component: VideoCallPage };
        },
      },
      {
        path: 'meetup',
        lazy: async () => {
          const { TeamMeetupPage } = await import('../features/team/pages/TeamMeetupPage.jsx');
          return { Component: TeamMeetupPage };
        },
      },
      {
        path: 'team/workload',
        lazy: async () => {
          const { TeamWorkloadPage } =
            await import('../features/team/pages/TeamWorkloadPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={teamWorkloadItem}>
                <TeamWorkloadPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'team',
        lazy: async () => {
          const { TeamPage } = await import('../features/team/pages/TeamPage.jsx');
          return { Component: TeamPage };
        },
      },
      {
        path: 'department',
        lazy: async () => {
          const { DepartmentPage } = await import('../features/department/pages/DepartmentPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={departmentItem}>
                <DepartmentPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'department/members',
        lazy: async () => {
          const { DepartmentMembersPage } =
            await import('../features/department/pages/DepartmentMembersPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={departmentItem}>
                <DepartmentMembersPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'department/attendance',
        lazy: async () => {
          const { DepartmentAttendancePage } =
            await import('../features/department/pages/DepartmentAttendancePage.jsx');
          return {
            Component: () => (
              <RequirePermission item={departmentItem}>
                <DepartmentAttendancePage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'department/teams',
        lazy: async () => {
          const { DepartmentTeamsPage } =
            await import('../features/department/pages/DepartmentTeamsPage.jsx');
          return {
            Component: () => (
              <RequirePermission item={departmentItem}>
                <DepartmentTeamsPage />
              </RequirePermission>
            ),
          };
        },
      },
      {
        path: 'no-access',
        lazy: async () => {
          const { NoAccessPage } = await import('../shell/pages/NoAccessPage.jsx');
          return { Component: NoAccessPage };
        },
      },
      {
        path: '*',
        lazy: async () => {
          const { NotFoundPage } = await import('../shell/pages/NotFoundPage.jsx');
          return { Component: NotFoundPage };
        },
      },
    ],
  },
];
