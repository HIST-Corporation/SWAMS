import { useTranslation } from 'react-i18next';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Avatar, Badge, EmptyState, ErrorState, Skeleton } from '@swams/ui';
import { useDepartmentScope, useDepartmentMembers } from '../hooks/useDepartment.js';

const TONE = { in: 'success', late: 'warning', leave: 'info', out: 'neutral' };

/** The site the person sits at — a label, not a second source of truth. */
function siteText(person) {
  return person.site || 'General 09:00–17:30';
}

/**
 * `/department/members` — this department's people: a searchable roster with
 * today's presence, the open work each person carries, and the teams they are
 * placed in. The server scoped the rows; the filter is presentation only.
 */
export function DepartmentMembersPage() {
  const { t } = useTranslation('department');
  const { t: tDashboard } = useTranslation('dashboard');
  const { t: tTeam } = useTranslation('team');
  const { t: tn } = useTranslation('nav');
  const [query, setQuery] = useState('');

  const scope = useDepartmentScope();
  const { rows, isLoading, error, refetch } = useDepartmentMembers(scope.id);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return rows;
    return rows.filter((person) => person.name.toLowerCase().includes(needle));
  }, [rows, query]);

  if (scope.isLoading || isLoading) {
    return (
      <div className="mx-auto grid max-w-page gap-4" aria-busy="true">
        <Skeleton className="h-8 w-56" />
        <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <Skeleton key={n} block className="h-24 rounded-card" />
          ))}
        </div>
      </div>
    );
  }
  if (scope.error || error) {
    const failure = error ?? scope.error;
    return <ErrorState message={failure.message} requestId={failure.requestId} onRetry={refetch} />;
  }

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl">{tn('nav.departmentMembers')}</h1>
          <p className="text-text-muted mt-1 text-sm">{t('membersSubtitle')}</p>
        </div>
        <nav className="flex flex-wrap gap-2 text-sm">
          <Link className="border-border rounded-input border px-3 py-2" to="/department">
            {tn('nav.department')}
          </Link>
          <Link className="border-border rounded-input border px-3 py-2" to="/department/teams">
            {tn('nav.departmentTeams')}
          </Link>
          <Link className="border-border rounded-input border px-3 py-2" to="/department/attendance">
            {tn('nav.departmentAttendance')}
          </Link>
        </nav>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{t('search')}</span>
          <input
            className="border-border bg-surface-sunken focus:border-primary w-64 rounded-input border px-3 py-2 text-sm outline-none"
            value={query}
            placeholder={t('namePlaceholder')}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <span className="text-text-faint text-sm">
          {t('peopleCount', { count: rows.length, total: rows.length, shown: visible.length })}
        </span>
      </div>

      {visible.length === 0 ? (
        <EmptyState title={query ? t('emptyTitle') : t('membersEmpty')} body={t('emptyBody')} />
      ) : (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((person) => (
            <article key={person.id} className="border-border bg-surface rounded-card border p-4">
              <div className="flex items-start justify-between gap-3">
                <span className="flex min-w-0 items-center gap-3">
                  <Avatar name={person.name} />
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{person.name}</span>
                    <span className="text-text-muted block truncate text-xs">
                      {tTeam(`roles.${person.roleKey}`, { defaultValue: person.roleKey })}
                    </span>
                  </span>
                </span>
                <Badge tone={TONE[person.presence] ?? 'neutral'}>
                  {tDashboard(`presence.${person.presence}`)}
                </Badge>
              </div>

              <dl className="text-text-muted mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-text-faint">{t('openTasks')}</dt>
                  <dd className="metric text-text font-medium">{person.tasks}</dd>
                </div>
                <div>
                  <dt className="text-text-faint">{t('status')}</dt>
                  <dd className="truncate">{person.status === 'online' ? t('online') : t('offline')}</dd>
                </div>
              </dl>

              <p className="text-text-faint mt-2 text-xs">{siteText(person)}</p>
            </article>
          ))}
        </section>
      )}

      {rows.length > 0 && visible.length === 0 ? (
        <button
          type="button"
          className="border-border bg-surface rounded-input border px-3 py-2 text-sm font-medium"
          onClick={() => setQuery('')}
        >
          {t('showAll')}
        </button>
      ) : null}
    </div>
  );
}
