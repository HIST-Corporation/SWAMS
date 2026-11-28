import { CheckCircle2, CircleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, Checkbox } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';

const STATUS_TONE = { in_progress: 'info', complete: 'success', cancelled: 'neutral' };

/**
 * One onboarding or offboarding checklist: progress, owner, due date and the
 * items still outstanding. Shared by the HR register and the employee profile,
 * so both read and tick the same record.
 */
export function ChecklistPanel({ checklist, onToggle, pendingKey = null }) {
  const { t, i18n } = useTranslation('people');
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';
  const today = new Date().toISOString().slice(0, 10);
  const locked = checklist.status !== 'in_progress';
  const percent = checklist.total ? Math.round((checklist.done / checklist.total) * 100) : 0;

  return (
    <section className="bg-surface border-border grid gap-4 rounded-card border p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold">{t(`checklists.types.${checklist.type}`)}</h2>
            <Badge tone={STATUS_TONE[checklist.status] ?? 'neutral'}>
              {t(`checklists.status.${checklist.status}`)}
            </Badge>
            {checklist.overdue > 0 ? (
              <Badge tone="danger">
                {t('checklists.overdueCount', { count: checklist.overdue })}
              </Badge>
            ) : null}
          </div>
          <p className="text-text-faint mt-1 text-xs">
            {t('checklists.started', {
              date: formatDateAd(new Date(checklist.startDate), { locale }),
            })}
            {checklist.source ? ` · ${t(`checklists.source.${checklist.source}`)}` : ''}
          </p>
        </div>
        <p className="tabular text-text-muted text-sm" role="status">
          {t('checklists.progress', { done: checklist.done, total: checklist.total })}
        </p>
      </div>

      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={checklist.total}
        aria-valuenow={checklist.done}
        aria-label={t('checklists.progressLabel', { type: t(`checklists.types.${checklist.type}`) })}
        className="bg-surface-sunken h-1.5 overflow-hidden rounded-pill"
      >
        <div className="bg-primary h-full rounded-pill" style={{ width: `${percent}%` }} />
      </div>

      {checklist.status === 'complete' ? (
        <p className="text-success-text flex items-center gap-1.5 text-xs">
          <CheckCircle2 aria-hidden="true" size={14} />
          {t('checklists.completeNote')}
        </p>
      ) : null}
      {checklist.status === 'cancelled' ? (
        <p className="text-text-muted text-xs">{t('checklists.cancelledNote')}</p>
      ) : null}

      <ul className="divide-border border-border divide-y rounded-input border">
        {checklist.items.map((item) => {
          const overdue = !item.done && item.dueDate < today;
          const label = t(`checklists.items.${item.key}`);
          const id = `${checklist.id}_${item.key}`;
          return (
            <li key={item.key} className="flex items-start gap-3 px-3 py-3">
              <Checkbox
                id={id}
                className="mt-0.5"
                checked={item.done}
                disabled={locked || pendingKey === item.key}
                onCheckedChange={(value) => onToggle(item, value === true)}
              />
              <div className="min-w-0 flex-1">
                <label htmlFor={id} className="text-sm">
                  {label}
                </label>
                <p className="text-text-faint mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                  <span>{t(`checklists.categories.${item.category}`)}</span>
                  <span aria-hidden="true">{' · '}</span>
                  <span>{t('checklists.owner', { owner: t(`checklists.owners.${item.owner}`) })}</span>
                  <span aria-hidden="true">{' · '}</span>
                  <span className={overdue ? 'text-danger-text' : undefined}>
                    {t('checklists.due', {
                      date: formatDateAd(new Date(item.dueDate), { locale }),
                    })}
                  </span>
                  {item.done && item.doneBy ? (
                    <>
                      <span aria-hidden="true">{' · '}</span>
                      <span>{t('checklists.doneBy', { name: item.doneBy, date: item.doneAt })}</span>
                    </>
                  ) : null}
                </p>
              </div>
              {overdue ? (
                <span className="text-danger-text flex items-center gap-1 text-xs">
                  <CircleAlert aria-hidden="true" size={13} />
                  {t('checklists.overdueItem')}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
