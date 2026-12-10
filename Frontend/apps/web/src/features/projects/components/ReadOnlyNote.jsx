import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { can } from '@swams/permissions';
import { useSession } from '../../../hooks/useSession.js';

/**
 * The one read-only line, shared by the list and the overview. It renders for a
 * session that cannot change a project (`projects.read` without
 * `projects.manage`) and links back to the company view when that view is open
 * to the session.
 */
export function ReadOnlyNote() {
  const { t } = useTranslation('projects');
  const { principal } = useSession();
  if (can(principal, 'projects.manage')) return null;

  return (
    <p className="text-text-muted text-sm">
      {t('readOnlyNote')}
      {can(principal, 'executive.read') ? (
        <>
          {' '}
          <Link className="text-primary whitespace-nowrap hover:underline" to="/executive">
            {t('backToExecutive')}
          </Link>
        </>
      ) : null}
    </p>
  );
}
