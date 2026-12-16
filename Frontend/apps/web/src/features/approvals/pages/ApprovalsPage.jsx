import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { can } from '@swams/permissions';
import { PageHeader, StatTile } from '@swams/ui';
import { useSession } from '../../../hooks/useSession.js';
import { CorrectionQueue, useCorrections } from '../../attendance/index.js';
import { ApprovalQueue, useLeaveRequests } from '../../leave/index.js';
import { StaffRequestsPanel } from '../../people/components/StaffRequestsPanel.jsx';
import { useChangeRequests } from '../../people/hooks/usePeople.js';

/**
 * `/approvals` — one place for the decisions a reviewer owes: leave requests a
 * reviewer may decide (`leave.approve`) and attendance corrections they may
 * review (`attendance.approve`). Each section renders the SAME queue component
 * its own feature page renders, with the same mutations, so a decision made
 * here is a decision made there — no second approval path.
 */
export function ApprovalsPage() {
  const { t } = useTranslation('leave');
  const { t: ta } = useTranslation('attendance');
  const { t: tc } = useTranslation('nav');
  const { t: tp } = useTranslation('people');
  const { principal } = useSession();
  const canApproveLeave = can(principal, 'leave.approve');
  const canReviewCorrections = can(principal, 'attendance.approve');
  const canManageStaff = can(principal, 'users.manage');

  const leave = useLeaveRequests({ status: 'pending', enabled: canApproveLeave });
  const corrections = useCorrections({ status: 'pending', enabled: canReviewCorrections });
  const staffRequests = useChangeRequests(
    { scope: 'org', status: 'pending' },
    { enabled: canManageStaff },
  );

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <PageHeader title={tc('approvals')} sub={t('approvalsSubtitle')} />

      <div className="grid gap-4 sm:grid-cols-2">
        <StatTile
          tone="brand"
          label={t('queue.title')}
          value={String(canApproveLeave ? leave.rows.length : 0)}
        />
        <StatTile
          label={ta('team.queue')}
          value={String(canReviewCorrections ? corrections.rows.length : 0)}
        />
        {canManageStaff ? (
          <StatTile
            label={tp('staffRequests.title')}
            value={String(staffRequests.rows.length)}
          />
        ) : null}
      </div>

      {canApproveLeave ? (
        <section className="grid gap-3" aria-labelledby="approvals-leave">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="approvals-leave" className="text-md">
              {t('queue.title')}
            </h2>
            <Link className="text-primary text-sm underline" to="/leave">
              {t('approvalsOpenLeave')}
            </Link>
          </div>
          <ApprovalQueue
            rows={leave.rows}
            isLoading={leave.isLoading}
            error={leave.error}
            onRetry={leave.refetch}
          />
        </section>
      ) : null}

      {canReviewCorrections ? (
        <section className="grid gap-3" aria-labelledby="approvals-corrections">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 id="approvals-corrections" className="text-md">
              {ta('team.queue')}
            </h2>
            <Link className="text-primary text-sm underline" to="/attendance/corrections">
              {t('approvalsOpenCorrections')}
            </Link>
          </div>
          <CorrectionQueue
            rows={corrections.rows}
            isLoading={corrections.isLoading}
            error={corrections.error}
            onRetry={corrections.refetch}
          />
        </section>
      ) : null}

      {canManageStaff ? (
        <section className="grid gap-3" aria-labelledby="approvals-staff-requests">
          <h2 id="approvals-staff-requests" className="text-md">
            {tp('staffRequests.title')}
          </h2>
          <p className="text-text-muted text-sm">{tp('staffRequests.hint')}</p>
          <StaffRequestsPanel />
        </section>
      ) : null}

      {!canApproveLeave && !canReviewCorrections && !canManageStaff ? (
        <p className="text-text-muted text-sm">{t('approvalsDenied')}</p>
      ) : null}
    </div>
  );
}
