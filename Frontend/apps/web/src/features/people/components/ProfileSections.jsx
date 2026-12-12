import { Link } from 'react-router-dom';
import { Badge } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { mockBacked } from '../../../mocks/index.js';

const Row = ({ label, children }) => (
  <div className="border-border grid gap-0.5 border-b py-2.5 last:border-0 sm:grid-cols-[12rem_minmax(0,1fr)]">
    <dt className="text-text-faint text-xs">{label}</dt>
    <dd className="text-sm">{children ?? '—'}</dd>
  </div>
);

export function ProfileOverview({ person, access, t, locale }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="bg-surface border-border rounded-card border p-4">
        <h3 className="text-text-faint mb-2 text-xs font-semibold uppercase tracking-wide">
          {t('profile.overview.employment')}
        </h3>
        <dl>
          <Row label={t('profile.employeeId')}>{person.employeeId}</Row>
          <Row label={t('profile.designation')}>{t(`nav.job.${person.designationKey}`, { ns: 'nav' })}</Row>
          <Row label={t('profile.department')}>{t(`departments.${person.dept}`, { defaultValue: person.dept })}</Row>
          <Row label={t('profile.team')}>{person.team}</Row>
          <Row label={t('profile.site')}>{person.site}</Row>
          <Row label={t('profile.joined')}>{formatDateAd(new Date(person.joinDate), { locale })}</Row>
          <Row label={t('profile.type')}>{t(`employmentType.${person.employmentType}`)}</Row>
          <Row label={t('profile.status')}>
            <Badge tone={person.status === 'active' ? 'success' : 'warning'}>
              {t(`status.${person.status}`)}
            </Badge>
          </Row>
        </dl>
      </div>

      <div className="grid content-start gap-4">
        <div className="bg-surface border-border rounded-card border p-4">
          <h3 className="text-text-faint mb-2 text-xs font-semibold uppercase tracking-wide">
            {t('profile.overview.contact')}
          </h3>
          <dl>
            <Row label={t('profile.email')}>{person.email}</Row>
            <Row label={t('profile.phone')}>{person.phone}</Row>
            <Row label={t('profile.address')}>{person.address}</Row>
          </dl>
        </div>

        <div className="bg-surface border-border rounded-card border p-4">
          <h3 className="text-text-faint mb-2 text-xs font-semibold uppercase tracking-wide">
            {t('profile.overview.related')}
          </h3>
          <div className="grid gap-2 text-sm">
            <Link className="text-primary underline" to={`/leave?request=&employee=${person.id}`}>
              {t('profile.overview.leave')}
            </Link>
            {access.canSeeAttendance ? (
              <Link className="text-primary underline" to="/attendance/team">
                {t('profile.overview.attendance')}
              </Link>
            ) : null}
            <Link className="text-primary underline" to={`/payroll?period=&employee=${person.id}`}>
              {t('profile.overview.payroll')}
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ProfilePersonal({ person, access, t }) {
  if (!access.canSeePersonal) {
    return <p className="text-text-muted text-sm">{t('profile.personal.denied')}</p>;
  }
  const p = person.personal ?? {};
  return (
    <div className="bg-surface border-border rounded-card border p-4">
      <h3 className="text-text-faint mb-2 text-xs font-semibold uppercase tracking-wide">
        {t('profile.personal.title')}
      </h3>
      <dl>
        <Row label={t('profile.personal.dob')}>{p.dateOfBirth}</Row>
        <Row label={t('profile.personal.citizenship')}>{p.citizenshipNo}</Row>
        <Row label={t('profile.personal.pan')}>{p.panNo}</Row>
        <Row label={t('profile.personal.emergencyName')}>{p.emergencyName}</Row>
        <Row label={t('profile.personal.emergencyPhone')}>{p.emergencyPhone}</Row>
      </dl>
      {mockBacked ? (
        <p className="text-text-faint mt-3 text-xs">{t('profile.personal.note')}</p>
      ) : null}
    </div>
  );
}

export function ProfileEmployment({ person, t, locale }) {
  return (
    <div className="bg-surface border-border rounded-card border p-4">
      <h3 className="text-text-faint mb-2 text-xs font-semibold uppercase tracking-wide">
        {t('profile.employment.title')}
      </h3>
      <dl>
        <Row label={t('profile.employment.type')}>{t(`employmentType.${person.employmentType}`)}</Row>
        <Row label={t('profile.employment.joined')}>
          {formatDateAd(new Date(person.joinDate), { locale })}
        </Row>
        <Row label={t('profile.employment.manager')}>
          {person.managerId ? person.managerId : t('profile.employment.none')}
        </Row>
        <Row label={t('profile.employment.status')}>{t(`status.${person.status}`)}</Row>
      </dl>
      <p className="text-text-faint mt-3 text-xs">{t('profile.employment.hint')}</p>
    </div>
  );
}
