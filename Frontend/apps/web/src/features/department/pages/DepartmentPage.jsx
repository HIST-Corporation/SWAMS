import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { can } from '@swams/permissions';
import { Avatar, Button, Card, CardTitle, EmptyState, ErrorState, Skeleton } from '@swams/ui';
import { useSession } from '../../../hooks/useSession.js';
import { useDepartmentScope, useDepartment, useDepartmentMembers, useUpdateDepartment } from '../hooks/useDepartment.js';

/** The edit card — only rendered for a session that holds `team.manage`. */
function DepartmentForm({ department, members }) {
  const { t } = useTranslation('department');
  const [name, setName] = useState(department.name);
  const [description, setDescription] = useState(department.description ?? '');
  const [managerId, setManagerId] = useState(department.manager?.id ?? '');
  const [saved, setSaved] = useState(false);
  const update = useUpdateDepartment(department.id, { onSuccess: () => setSaved(true) });

  const submit = (event) => {
    event.preventDefault();
    setSaved(false);
    update.mutate({
      name,
      description: description.trim() ? description.trim() : null,
      managerId: managerId || null,
    });
  };

  return (
    <Card aria-labelledby="department-edit-heading">
      <CardTitle id="department-edit-heading" className="mb-0">
        {t('edit.title')}
      </CardTitle>
      <form className="mt-4 grid gap-3" onSubmit={submit}>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{t('edit.name')}</span>
          <input
            className="border-border bg-surface-sunken focus:border-primary rounded-input border px-3 py-2 text-sm outline-none"
            value={name}
            maxLength={60}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{t('edit.description')}</span>
          <textarea
            className="border-border bg-surface-sunken focus:border-primary rounded-input min-h-20 border px-3 py-2 text-sm outline-none"
            value={description}
            maxLength={280}
            onChange={(event) => setDescription(event.target.value)}
          />
          <span className="text-text-faint text-xs">{t('edit.descriptionHint')}</span>
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-medium">{t('edit.manager')}</span>
          <select
            className="border-border bg-surface-sunken focus:border-primary rounded-input border px-3 py-2 text-sm outline-none"
            value={managerId}
            onChange={(event) => setManagerId(event.target.value)}
          >
            <option value="">{t('edit.noManager')}</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
          <span className="text-text-faint text-xs">{t('edit.managerHint')}</span>
        </label>

        {update.error ? (
          <p className="text-danger text-sm" role="alert">{update.error.message}</p>
        ) : null}
        {saved ? <p className="text-success-text text-sm" role="status">{t('edit.saved')}</p> : null}

        <div>
          <Button type="submit" disabled={update.isPending}>
            {update.isPending ? t('edit.saving') : t('edit.save')}
          </Button>
        </div>
      </form>
    </Card>
  );
}

/**
 * `/department` — the manager's department record (Phase 3). HR and the owner
 * open the org's first department; a manager opens the one they are placed in.
 * The server scopes both reads and writes, so this page never asks for a
 * department it may not see.
 */
export function DepartmentPage() {
  const { t } = useTranslation('department');
  const { t: tn } = useTranslation('nav');
  const { principal } = useSession();
  const scope = useDepartmentScope();
  const { department, isLoading, error, refetch } = useDepartment(scope.id);
  const { rows: members } = useDepartmentMembers(scope.id);

  if (scope.isLoading || isLoading) {
    return (
      <div className="mx-auto grid max-w-page gap-4" aria-busy="true">
        <Skeleton className="h-8 w-56" />
        <Skeleton block className="h-36 rounded-card" />
      </div>
    );
  }
  if (scope.error || error) {
    const failure = error ?? scope.error;
    return <ErrorState message={failure.message} requestId={failure.requestId} onRetry={refetch} />;
  }
  if (!scope.id) {
    return (
      <div className="mx-auto max-w-page">
        <EmptyState title={t('unassignedTitle')} body={t('unassignedBody')} />
      </div>
    );
  }
  if (!department) return null;

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-xl md:text-2xl">{department.name}</h1>
          <p className="text-text-muted mt-1 text-sm">
            {department.description ?? t('noDescription')}
          </p>
        </div>
        <nav className="flex flex-wrap gap-2 text-sm">
          <Link className="border-border rounded-input border px-3 py-2" to="/department/members">
            {tn('nav.departmentMembers')}
          </Link>
          <Link className="border-border rounded-input border px-3 py-2" to="/department/teams">
            {tn('nav.departmentTeams')}
          </Link>
          <Link className="border-border rounded-input border px-3 py-2" to="/department/attendance">
            {tn('nav.departmentAttendance')}
          </Link>
        </nav>
      </header>

      <section className="grid gap-3 sm:grid-cols-3">
        <div className="border-border bg-surface rounded-card border p-4">
          <p className="text-text-faint text-[11px] font-semibold uppercase tracking-wide">{t('headcount')}</p>
          <p className="metric mt-1 text-2xl font-semibold">{department.headcount}</p>
        </div>
        <div className="border-border bg-surface rounded-card border p-4">
          <p className="text-text-faint text-[11px] font-semibold uppercase tracking-wide">{t('teams')}</p>
          <p className="metric mt-1 text-2xl font-semibold">{department.teams.length}</p>
        </div>
        <div className="border-border bg-surface rounded-card border p-4">
          <p className="text-text-faint text-[11px] font-semibold uppercase tracking-wide">{t('manager')}</p>
          {department.manager ? (
            <span className="mt-1 flex items-center gap-2">
              <Avatar name={department.manager.name} size="sm" />
              <span className="truncate text-sm font-medium">{department.manager.name}</span>
            </span>
          ) : (
            <p className="text-text-muted mt-2 text-sm">{t('noManager')}</p>
          )}
        </div>
      </section>

      {can(principal, 'team.manage') ? (
        <DepartmentForm
          key={`${department.id}:${department.name}:${department.manager?.id ?? ''}`}
          department={department}
          members={members}
        />
      ) : null}
    </div>
  );
}
