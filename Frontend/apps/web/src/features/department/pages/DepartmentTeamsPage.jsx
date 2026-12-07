import { useTranslation } from 'react-i18next';
import { Avatar, EmptyState, ErrorState, Skeleton } from '@swams/ui';
import { useDepartmentScope, useDepartment } from '../hooks/useDepartment.js';

/**
 * `/department/teams` — the teams placed in this department, read from the
 * department record. The server scopes the record to the session.
 */
export function DepartmentTeamsPage() {
  const { t } = useTranslation('department');
  const scope = useDepartmentScope();
  const { department, isLoading, error, refetch } = useDepartment(scope.id);

  if (scope.isLoading || isLoading) {
    return (
      <div className="mx-auto grid max-w-page gap-4" aria-busy="true">
        <Skeleton className="h-8 w-56" />
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((n) => (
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
  if (!department) return null;

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <header>
        <h1 className="text-xl md:text-2xl">{t('teamsTitle')}</h1>
        <p className="text-text-muted mt-1 text-sm">{t('teamsSubtitle', { name: department.name })}</p>
      </header>

      {department.teams.length === 0 ? (
        <EmptyState title={t('teamsEmpty')} />
      ) : (
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {department.teams.map((team) => (
            <article key={team.id} className="border-border bg-surface rounded-card border p-4">
              <h2 className="text-base font-medium">{team.name}</h2>
              <p className="text-text-muted mt-1 text-xs">{t('teamMembers', { count: team.members })}</p>
              <div className="mt-3 flex items-center gap-2 text-sm">
                {team.lead ? (
                  <>
                    <Avatar name={team.lead.name} size="sm" />
                    <span className="truncate">{team.lead.name}</span>
                  </>
                ) : (
                  <span className="text-text-faint">{t('noLead')}</span>
                )}
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
