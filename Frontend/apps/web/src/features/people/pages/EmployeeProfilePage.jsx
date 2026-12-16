import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, KeyRound, Pencil, UserCog } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Avatar, Badge, Button, ErrorState, PageHeader, Skeleton, useToast } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { EmployeeFormDialog } from '../components/EmployeeFormDialog.jsx';
import { SetupLinkDialog } from '../components/SetupLinkDialog.jsx';
import { StatusChangeDialog } from '../components/StatusChangeDialog.jsx';
import { ProfileActivity } from '../components/ProfileActivity.jsx';
import { ProfileChecklists } from '../components/ProfileChecklists.jsx';
import { ProfileCompensation } from '../components/ProfileCompensation.jsx';
import { ProfileDocuments } from '../components/ProfileDocuments.jsx';
import {
  ProfileEmployment,
  ProfileOverview,
  ProfilePersonal,
} from '../components/ProfileSections.jsx';
import { useIssueSetupLink, usePeopleMeta, usePerson } from '../hooks/usePeople.js';

const TABS = [
  'overview',
  'personal',
  'employment',
  'attendance',
  'leave',
  'compensation',
  'documents',
  'checklists',
  'activity',
];

/**
 * `/people/:id` — one employee's record. Sections the session may not read are
 * both hidden and refused by the mock API; the profile never fills the gap
 * with guessed data. Sensitive employment changes ask for confirmation and a
 * reason, and archive instead of deleting.
 */
export function EmployeeProfilePage() {
  const { id } = useParams();
  const { t, i18n } = useTranslation('people');
  const [params, setParams] = useSearchParams();
  const tab = TABS.includes(params.get('tab')) ? params.get('tab') : 'overview';
  const [editing, setEditing] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);
  const [setupLink, setSetupLink] = useState(null);
  const issueSetupLink = useIssueSetupLink();
  const { toast } = useToast();
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  const meta = usePeopleMeta();
  const { person, access, isLoading, error, refetch } = usePerson(id);

  if (isLoading) {
    return (
      <div className="mx-auto grid max-w-page gap-4" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton block className="h-44 rounded-card" />
        <Skeleton block className="h-64 rounded-card" />
      </div>
    );
  }
  if (error) {
    return <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} />;
  }
  if (!person) return null;

  const visibleTabs = TABS.filter((key) => key !== 'compensation' || access.canSeeCompensation);

  return (
    <div className="mx-auto grid max-w-page gap-5">
      <Link to="/people" className="text-text-muted hover:text-text inline-flex items-center gap-1.5 text-sm">
        <ArrowLeft aria-hidden="true" size={15} />
        {t('profile.back')}
      </Link>

      <PageHeader
        title={person.name}
        sub={t('profile.subtitle', {
          designation: t(`nav.job.${person.designationKey}`, { ns: 'nav' }),
          dept: t(`departments.${person.dept}`, { defaultValue: person.dept }),
        })}
        actions={
          access.canEdit ? (
            <>
              <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>
                <Pencil aria-hidden="true" size={15} />
                {t('profile.edit')}
              </Button>
              <Button variant="secondary" size="sm" onClick={() => setChangingStatus(true)}>
                <UserCog aria-hidden="true" size={15} />
                {t('profile.changeStatus')}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                loading={issueSetupLink.isPending}
                disabled={issueSetupLink.isPending}
                onClick={() =>
                  issueSetupLink.mutate(id, {
                    onSuccess: (result) =>
                      setSetupLink({
                        url: `${window.location.origin}/reset-password?token=${result.setup.token}`,
                        email: person?.email ?? '',
                        emailStatus: result.setup.emailStatus,
                      }),
                    onError: (failure) =>
                      toast({ title: failure.message, variant: 'danger' }),
                  })
                }
              >
                <KeyRound aria-hidden="true" size={15} />
                {t('profile.setupLink')}
              </Button>
            </>
          ) : null
        }
      />

      <section className="bg-surface border-border flex flex-wrap items-center gap-4 rounded-card border p-5">
        <Avatar name={person.name} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="text-text-muted text-sm">{person.email}</p>
          <p className="text-text-faint tabular mt-0.5 text-xs">
            {person.employeeId}
            {' \u00b7 '}
            {t('profile.joinedOn', { date: formatDateAd(new Date(person.joinDate), { locale }) })}
          </p>
        </div>
        <Badge tone={person.status === 'active' ? 'success' : 'warning'}>
          {t(`status.${person.status}`)}
        </Badge>
        <Badge tone="info">{t(`employmentType.${person.employmentType}`)}</Badge>
      </section>

      <div className="border-border flex gap-1 overflow-x-auto border-b" role="tablist" aria-label={t('profile.tabsLabel')}>
        {visibleTabs.map((key) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setParams({ tab: key })}
            className={`rounded-t-input shrink-0 px-3 py-2 text-sm font-medium ${
              tab === key
                ? 'border-primary bg-primary-soft text-primary border-b-2'
                : 'text-text-muted hover:text-text'
            }`}
          >
            {t(`profile.tabs.${key}`)}
          </button>
        ))}
      </div>

      <div role="tabpanel">
        {tab === 'overview' ? (
          <ProfileOverview person={person} access={access} t={t} locale={locale} />
        ) : null}
        {tab === 'personal' ? (
          <ProfilePersonal
            key={person.id}
            person={person}
            access={access}
            t={t}
            onSaved={(message) => toast({ title: message, variant: 'success' })}
          />
        ) : null}
        {tab === 'employment' ? <ProfileEmployment person={person} t={t} locale={locale} /> : null}
        {tab === 'attendance' ? (
          <section className="bg-surface border-border grid gap-2 rounded-card border p-5">
            <p className="text-sm">{t('profile.attendance.note')}</p>
            <Link className="text-primary text-sm underline" to="/attendance/team">
              {t('profile.attendance.open')}
            </Link>
          </section>
        ) : null}
        {tab === 'leave' ? (
          <section className="bg-surface border-border grid gap-2 rounded-card border p-5">
            <p className="text-sm">{t('profile.leave.note')}</p>
            <Link className="text-primary text-sm underline" to="/leave">
              {t('profile.leave.open')}
            </Link>
          </section>
        ) : null}
        {tab === 'compensation' ? (
          <ProfileCompensation person={person} access={access} />
        ) : null}
        {tab === 'documents' ? (
          <ProfileDocuments
            person={person}
            access={access}
            t={t}
            onSaved={(message) => toast({ title: message, variant: 'success' })}
          />
        ) : null}
        {tab === 'checklists' ? <ProfileChecklists person={person} access={access} /> : null}
        {tab === 'activity' ? <ProfileActivity person={person} t={t} /> : null}
      </div>

      {editing ? (
        <EmployeeFormDialog
          open
          person={person}
          meta={meta}
          onClose={() => setEditing(false)}
          onSaved={(_person, message) => {
            setEditing(false);
            toast({ title: message, variant: 'success' });
          }}
        />
      ) : null}
      {changingStatus ? (
        <StatusChangeDialog
          open
          person={person}
          onClose={() => setChangingStatus(false)}
          onSaved={(message) => toast({ title: message, variant: 'success' })}
        />
      ) : null}
      {setupLink ? (
        <SetupLinkDialog
          url={setupLink.url}
          email={setupLink.email}
          emailStatus={setupLink.emailStatus}
          onClose={() => setSetupLink(null)}
        />
      ) : null}
    </div>
  );
}
