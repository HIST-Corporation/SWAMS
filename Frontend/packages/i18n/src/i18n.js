import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';

import enCommon from '../locales/en/common.json';
import enNav from '../locales/en/nav.json';
import enAttendance from '../locales/en/attendance.json';
import enDashboard from '../locales/en/dashboard.json';
import enMessages from '../locales/en/messages.json';
import enMeetings from '../locales/en/meetings.json';
import enTeam from '../locales/en/team.json';
import enVideo from '../locales/en/video.json';
import enLeave from '../locales/en/leave.json';
import enPayroll from '../locales/en/payroll.json';
import enMarketing from '../locales/en/marketing.json';
import enNotifications from '../locales/en/notifications.json';
import enSettings from '../locales/en/settings.json';
import enAudit from '../locales/en/audit.json';
import enReports from '../locales/en/reports.json';
import enCalendar from '../locales/en/calendar.json';
import enTasks from '../locales/en/tasks.json';
import enConsole from '../locales/en/console.json';
import enPeople from '../locales/en/people.json';
import enRecruitment from '../locales/en/recruitment.json';
import enPerformance from '../locales/en/performance.json';
import enPolicies from '../locales/en/policies.json';
import enTeamLead from '../locales/en/teamLead.json';
import enDepartment from '../locales/en/department.json';
import enProjects from '../locales/en/projects.json';
import enExecutive from '../locales/en/executive.json';
import neCommon from '../locales/ne/common.json';
import neNav from '../locales/ne/nav.json';
import neAttendance from '../locales/ne/attendance.json';
import neDashboard from '../locales/ne/dashboard.json';
import neMessages from '../locales/ne/messages.json';
import neMeetings from '../locales/ne/meetings.json';
import neTeam from '../locales/ne/team.json';
import neVideo from '../locales/ne/video.json';
import neLeave from '../locales/ne/leave.json';
import nePayroll from '../locales/ne/payroll.json';
import neMarketing from '../locales/ne/marketing.json';
import neNotifications from '../locales/ne/notifications.json';
import neSettings from '../locales/ne/settings.json';
import neAudit from '../locales/ne/audit.json';
import neReports from '../locales/ne/reports.json';
import neCalendar from '../locales/ne/calendar.json';
import neTasks from '../locales/ne/tasks.json';
import neConsole from '../locales/ne/console.json';
import nePeople from '../locales/ne/people.json';
import neRecruitment from '../locales/ne/recruitment.json';
import nePerformance from '../locales/ne/performance.json';
import nePolicies from '../locales/ne/policies.json';
import neTeamLead from '../locales/ne/teamLead.json';
import neDepartment from '../locales/ne/department.json';
import neProjects from '../locales/ne/projects.json';
import neExecutive from '../locales/ne/executive.json';

export const LANGUAGES = ['en', 'ne'];
export const DEFAULT_LANGUAGE = 'en';

/** Per-feature namespaces live in `locales/{lng}/<feature>.json` (Section 8.10). */
export const resources = {
  en: {
    common: enCommon,
    nav: enNav,
    attendance: enAttendance,
    dashboard: enDashboard,
    messages: enMessages,
    meetings: enMeetings,
    team: enTeam,
    video: enVideo,
    leave: enLeave,
    payroll: enPayroll,
    marketing: enMarketing,
    notifications: enNotifications,
    settings: enSettings,
    audit: enAudit,
    reports: enReports,
    tasks: enTasks,
    calendar: enCalendar,
    console: enConsole,
    people: enPeople,
    recruitment: enRecruitment,
    performance: enPerformance,
    policies: enPolicies,
    teamLead: enTeamLead,
    department: enDepartment,
    projects: enProjects,
    executive: enExecutive,
  },
  ne: {
    common: neCommon,
    nav: neNav,
    attendance: neAttendance,
    dashboard: neDashboard,
    messages: neMessages,
    meetings: neMeetings,
    team: neTeam,
    video: neVideo,
    leave: neLeave,
    payroll: nePayroll,
    marketing: neMarketing,
    notifications: neNotifications,
    settings: neSettings,
    audit: neAudit,
    reports: neReports,
    tasks: neTasks,
    calendar: neCalendar,
    console: neConsole,
    people: nePeople,
    recruitment: neRecruitment,
    performance: nePerformance,
    policies: nePolicies,
    teamLead: neTeamLead,
    department: neDepartment,
    projects: neProjects,
    executive: neExecutive,
  },
};

/**
 * Idempotent i18next bootstrap shared by web / marketing / console.
 * @param {{ lng?: string, fallbackLng?: string }} [options]
 */
export function initI18n(options = {}) {
  if (!i18n.isInitialized) {
    i18n.use(initReactI18next).init({
      resources,
      lng: options.lng ?? DEFAULT_LANGUAGE,
      fallbackLng: options.fallbackLng ?? DEFAULT_LANGUAGE,
      defaultNS: 'common',
      ns: [
        'common',
        'nav',
        'attendance',
        'dashboard',
        'messages',
        'meetings',
        'team',
        'video',
        'leave',
        'payroll',
        'marketing',
        'notifications',
        'settings',
        'audit',
        'reports',
        'tasks',
        'calendar',
        'console',
        'department',
        'projects',
        'people',
        'recruitment',
        'performance',
        'policies',
        'executive',
      ],
      interpolation: {
        // React already escapes; ICU messages come from our own catalogs.
        escapeValue: false,
      },
      returnNull: false,
    });
  }
  return i18n;
}

export default i18n;
