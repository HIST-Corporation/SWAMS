import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { CircleCheck, Info, TriangleAlert } from 'lucide-react';
import { Card, CardTitle } from '@swams/ui';
import { formatPercent } from '@swams/i18n';

const ICONS = {
  warning: TriangleAlert,
  neutral: Info,
  ok: CircleCheck,
};

const INK = {
  warning: 'text-warning-text',
  neutral: 'text-text-faint',
  ok: 'text-success-text',
};

/**
 * Organization health — the short list of things that need a leadership look:
 * departments under the target, absence today, and the two approval queues that
 * belong to other owners.
 *
 * The queues are named, never claimed: HR owns leave, managers own corrections.
 * The CEO reads them to see the organization's state; the buttons stay with the
 * roles that hold the approval permission.
 */
export function OrgHealth({ board, approvals = {}, target = null }) {
  const { t } = useTranslation('executive');
  const k = board.kpi ?? {};
  const departments = board.departments ?? [];
  const targetLabel = target === null ? null : formatPercent(target, { digits: 0 });
  const below =
    targetLabel === null ? [] : departments.filter((dept) => Number(dept.rate) < target);
  const pendingLeave = k.pendingLeave ?? 0;
  const pendingCorrections = approvals.pendingCorrections ?? 0;
  const absent = k.absent ?? 0;
  const quiet =
    absent === 0 && pendingLeave === 0 && pendingCorrections === 0 && below.length === 0;

  const items = [];
  if (below.length > 0) {
    items.push({
      id: 'below',
      tone: 'warning',
      title: t('health.belowTarget', { count: below.length, target: targetLabel }),
      body: below.map((dept) => dept.name).join(', '),
      to: '/analytics',
      linkLabel: t('health.openReports'),
    });
  } else if (targetLabel !== null) {
    items.push({
      id: 'above',
      tone: 'ok',
      title: t('health.allAbove', { target: targetLabel }),
    });
  }

  if (absent > 0) {
    items.push({
      id: 'absence',
      tone: 'warning',
      title: t('health.absenceTitle'),
      body: t('health.absenceBody', { absent, unexcused: k.unexcused ?? 0 }),
      to: '/reports',
      linkLabel: t('health.openReports'),
    });
  }

  if (pendingLeave > 0) {
    items.push({
      id: 'leave',
      tone: 'neutral',
      title: t('health.leaveTitle'),
      body: `${t('health.leaveBody', { count: pendingLeave })} ${t('health.hrOwner')}`,
    });
  }

  if (pendingCorrections > 0) {
    items.push({
      id: 'corrections',
      tone: 'neutral',
      title: t('health.correctionsTitle'),
      body: `${t('health.correctionsBody', { count: pendingCorrections })} ${t(
        'health.managerOwner',
      )}`,
    });
  }

  return (
    <Card aria-labelledby="exec-health">
      <CardTitle id="exec-health">{t('health.title')}</CardTitle>
      <p className="text-text-faint text-xs">{t('health.subtitle')}</p>

      {quiet ? (
        <div className="mt-4 text-sm">
          <p className="text-text">{t('health.emptyTitle')}</p>
          <p className="text-text-faint mt-1">{t('health.emptyBody')}</p>
        </div>
      ) : (
        <ul className="mt-4 grid gap-4">
          {items.map((item) => {
            const Icon = ICONS[item.tone] ?? ICONS.neutral;
            return (
              <li key={item.id} className="flex items-start gap-3">
                <Icon
                  aria-hidden="true"
                  size={16}
                  strokeWidth={1.75}
                  className={`mt-0.5 shrink-0 ${INK[item.tone] ?? INK.neutral}`}
                />
                <div className="min-w-0">
                  <p className="text-text text-sm font-medium">{item.title}</p>
                  {item.body ? <p className="text-text-muted mt-0.5 text-xs">{item.body}</p> : null}
                  {item.to ? (
                    <Link
                      to={item.to}
                      className="text-primary mt-1 inline-block text-xs font-medium hover:underline"
                    >
                      {item.linkLabel}
                    </Link>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
