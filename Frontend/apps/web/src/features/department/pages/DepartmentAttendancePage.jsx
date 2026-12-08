import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { Badge, ErrorState, Skeleton } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import {
  useDepartmentScope,
  useDepartmentAttendance,
  useDepartmentCoverage,
  useDepartmentSchedule,
} from '../hooks/useDepartment.js';

const STATUS_TONE = { in: 'success', late: 'warning', leave: 'info', absent: 'neutral' };

/** Today on the org's wall clock, as the date string the API expects. */
function nepalToday() {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kathmandu' });
}

function dateText(date, locale) {
  return formatDateAd(new Date(`${date}T12:00:00.000Z`), { locale });
}

/** "Mon 8" for a roster column heading. */
function dayText(date, locale) {
  return new Intl.DateTimeFormat(locale, { weekday: 'short', day: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${date}T12:00:00.000Z`),
  );
}

function hoursText(minutes) {
  if (!minutes) return '—';
  return `${Math.round((minutes / 60) * 10) / 10}`;
}

/**
 * `/department/attendance` — the department's register for one day, the shift
 * window it runs on, and approved leave across the next two weeks. All three
 * read server-computed, department-scoped payloads; the page never writes, so
 * punches and leave decisions stay on their own screens.
 */
export function DepartmentAttendancePage() {
  const { t, i18n } = useTranslation(['department', 'leave']);
  const { t: tn } = useTranslation('nav');
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';
  const [date, setDate] = useState(nepalToday);
  // Coverage and the roster start today, whatever day the register is showing.
  const from = nepalToday();

  const scope = useDepartmentScope();
  const { register, isLoading, error, refetch } = useDepartmentAttendance(scope.id, date);
  const coverage = useDepartmentCoverage(scope.id, { from, days: 14 });
  const week = useDepartmentSchedule(scope.id, from);

  if (scope.isLoading || isLoading || coverage.isLoading || week.isLoading) {
    return (
      <div className="mx-auto grid max-w-page gap-4" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton block className="h-28 rounded-card" />
        <Skeleton block className="h-56 rounded-card" />
      </div>
    );
  }
  const failure = error ?? coverage.error ?? week.error ?? scope.error;
  if (failure) {
    return (
      <ErrorState
        message={failure.message}
        requestId={failure.requestId}
        onRetry={() => {
          refetch();
          coverage.refetch();
          week.refetch();
        }}
      />
    );
  }

  const summary = register?.summary ?? { headcount: 0, in: 0, late: 0, leave: 0, absent: 0 };
  const rows = register?.rows ?? [];
  // Only days someone is actually away carry information; a blank day is noise.
  const away = (coverage?.coverage?.days ?? []).filter((day) => day.away.length > 0);
  const requests = coverage?.coverage?.rows ?? [];
  const roster = week.schedule?.rows ?? [];
  const weekDays = roster[0]?.days.map((day) => day.date) ?? [];

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl">{t('attendanceTitle')}</h1>
          <p className="text-text-muted mt-1 text-sm">{t('attendanceSubtitle')}</p>
        </div>
        <nav className="flex flex-wrap gap-2 text-sm">
          <Link className="border-border rounded-input border px-3 py-2" to="/department">
            {tn('nav.department')}
          </Link>
          <Link className="border-border rounded-input border px-3 py-2" to="/department/members">
            {tn('nav.departmentMembers')}
          </Link>
          <Link className="border-border rounded-input border px-3 py-2" to="/department/teams">
            {tn('nav.departmentTeams')}
          </Link>
        </nav>
      </header>

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {[
          ['headcount', summary.headcount],
          ['in', summary.in],
          ['late', summary.late],
          ['leave', summary.leave],
          ['absent', summary.absent],
        ].map(([key, value]) => (
          <div key={key} className="border-border bg-surface rounded-card border p-4">
            <p className="text-text-faint text-[11px] font-semibold uppercase tracking-wide">
              {t(`summary.${key}`)}
            </p>
            <p className="metric mt-1 text-2xl font-semibold">{value}</p>
          </div>
        ))}
      </section>

      <section className="border-border bg-surface rounded-card grid gap-3 border p-4" aria-labelledby="register-heading">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2 id="register-heading" className="text-base font-medium">
            {t('register')}
          </h2>
          <div className="flex flex-wrap items-end gap-3">
            {register?.shift ? (
              <p className="text-text-faint text-xs">
                {t('shiftWindow', {
                  name: register.shift.name,
                  start: register.shift.startTime,
                  end: register.shift.endTime,
                })}
              </p>
            ) : null}
            <label className="grid gap-1 text-xs">
              <span className="font-medium">{t('date')}</span>
              <input
                type="date"
                className="border-border bg-surface-sunken focus:border-primary rounded-input border px-2 py-1.5 outline-none"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </label>
          </div>
        </div>

        {rows.length === 0 ? (
          <p className="text-text-muted text-sm">{t('registerEmpty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-text-faint text-xs">
                <tr>
                  <th className="py-1 font-medium">{t('columnPerson')}</th>
                  <th className="py-1 font-medium">{t('columnSite')}</th>
                  <th className="py-1 font-medium">{t('columnStatus')}</th>
                  <th className="py-1 font-medium">{t('columnIn')}</th>
                  <th className="py-1 font-medium">{t('columnOut')}</th>
                  <th className="py-1 font-medium">{t('columnHours')}</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((person) => (
                  <tr key={person.id} className="border-border border-t">
                    <td className="py-1.5">{person.name}</td>
                    <td className="text-text-muted py-1.5 text-xs">{person.site}</td>
                    <td className="py-1.5">
                      <Badge tone={STATUS_TONE[person.status] ?? 'neutral'}>
                        {t(`attendanceStatus.${person.status}`)}
                      </Badge>
                    </td>
                    <td className="tabular py-1.5 text-xs">{person.clockIn ?? '—'}</td>
                    <td className="tabular py-1.5 text-xs">{person.clockOut ?? '—'}</td>
                    <td className="tabular py-1.5 text-xs">{hoursText(person.workedMinutes)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="border-border bg-surface rounded-card grid gap-3 border p-4" aria-labelledby="schedule-heading">
        <div>
          <h2 id="schedule-heading" className="text-base font-medium">
            {t('scheduleTitle')}
          </h2>
          <p className="text-text-faint text-xs">
            {t('scheduleSubtitle', { name: week.schedule?.departmentName ?? '', days: weekDays.length })}
          </p>
        </div>
        {roster.length === 0 ? (
          <p className="text-text-muted text-sm">{t('registerEmpty')}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-text-faint text-xs">
                <tr>
                  <th className="py-1 font-medium">{t('columnPerson')}</th>
                  {weekDays.map((day) => (
                    <th key={day} className="px-1 py-1 text-center font-medium">
                      {dayText(day, locale)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {roster.map((person) => (
                  <tr key={person.id} className="border-border border-t">
                    <td className="py-1.5 whitespace-nowrap">
                      {person.name}
                      <span className="text-text-faint ml-2 text-xs">{person.site}</span>
                    </td>
                    {/* The shift window is printed once above; a cell only marks time away. */}
                    {person.days.map((day) => (
                      <td key={day.date} className="px-1 py-1.5 text-center">
                        {day.status === 'leave' ? (
                          <Badge tone="info">{t('attendanceStatus.leave')}</Badge>
                        ) : day.status === 'off' ? (
                          <Badge tone="neutral">{t('attendanceStatus.off')}</Badge>
                        ) : null}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="border-border bg-surface rounded-card grid gap-3 border p-4" aria-labelledby="coverage-heading">
          <div>
            <h2 id="coverage-heading" className="text-base font-medium">
              {t('coverageTitle')}
            </h2>
            <p className="text-text-faint text-xs">
              {t('coverageSubtitle', { name: coverage?.coverage?.departmentName ?? '', days: 14 })}
            </p>
          </div>
          {requests.length === 0 ? (
            <p className="text-text-muted text-sm">{t('coverageEmpty')}</p>
          ) : (
            <ul className="grid gap-2">
              {requests.map((request) => (
                <li
                  key={request.id}
                  className="border-border flex flex-wrap items-center justify-between gap-2 rounded-input border px-3 py-2"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-sm">{request.person.name}</span>
                    <span className="text-text-faint text-xs">
                      {t('coverageLine', {
                        type: t(`leave:types.${request.typeKey}`),
                        from: dateText(request.from, locale),
                        to: dateText(request.to, locale),
                      })}
                    </span>
                  </span>
                  <Badge tone={request.status === 'approved' ? 'success' : 'warning'}>
                    {t(`leaveStatus.${request.status}`)}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="border-border bg-surface rounded-card grid gap-2 border p-4" aria-labelledby="away-heading">
          <h2 id="away-heading" className="text-base font-medium">
            {t('awayTitle')}
          </h2>
          {away.length === 0 ? (
            <p className="text-text-muted text-sm">{t('coverageEmpty')}</p>
          ) : (
            <ul className="grid gap-1 text-sm">
              {away.map((day) => (
                <li key={day.date} className="border-border/60 flex items-center justify-between gap-2 border-b py-1 last:border-0">
                  <span className="text-text-muted tabular text-xs">{dateText(day.date, locale)}</span>
                  <span>{day.away.map((person) => person.name).join(', ')}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
