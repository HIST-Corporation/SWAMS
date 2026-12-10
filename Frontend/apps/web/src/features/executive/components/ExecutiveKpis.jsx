import { useTranslation } from 'react-i18next';
import { ArrowDownRight, ArrowUpRight, CircleCheck, TrendingUp, TriangleAlert, Users } from 'lucide-react';
import { StatTile } from '@swams/ui';
import { formatPercent } from '@swams/i18n';

/**
 * The four company figures an executive needs first: how big the workforce is,
 * how much of it is present, and what is missing.
 *
 * Every number comes from ONE payload (`GET /org/dashboard`), so the tiles, the
 * trend chart and the department table can never disagree. The client formats;
 * it never recomputes a rate. A delta is shown only when the server sent one.
 */
export function ExecutiveKpis({ board }) {
  const { t } = useTranslation('executive');
  const k = board.kpi ?? {};
  const target = board.trend?.target ?? null;
  const expected = board.presence?.expected ?? k.headcount ?? 0;
  const delta = k.headcountDelta ?? 0;
  const rate = formatPercent(k.rate ?? 0);

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <StatTile
        tone="brand"
        icon={<Users aria-hidden="true" size={18} strokeWidth={1.75} />}
        badge={
          delta === 0 ? null : (
            <Pill
              tone={delta > 0 ? 'success' : 'warning'}
              icon={
                delta > 0 ? (
                  <ArrowUpRight aria-hidden="true" size={12} strokeWidth={2.25} />
                ) : (
                  <ArrowDownRight aria-hidden="true" size={12} strokeWidth={2.25} />
                )
              }
              label={`${delta > 0 ? '+' : '−'}${Math.abs(delta)}`}
              srText={t(delta > 0 ? 'kpi.deltaUp' : 'kpi.deltaDown', { count: Math.abs(delta) })}
            />
          )
        }
        label={t('kpi.headcount')}
        value={String(k.headcount ?? 0)}
        hint={t('kpi.headcountHint')}
      />

      <StatTile
        icon={<TrendingUp aria-hidden="true" size={18} strokeWidth={1.75} />}
        badge={
          target === null ? null : (
            <Pill
              tone="neutral"
              icon={<CircleCheck aria-hidden="true" size={12} strokeWidth={2.25} />}
              label={t('kpi.target', { value: formatPercent(target, { digits: 0 }) })}
            />
          )
        }
        label={t('kpi.rate')}
        value={rate}
        hint={t('kpi.rateHint')}
      />

      <StatTile
        icon={<CircleCheck aria-hidden="true" size={18} strokeWidth={1.75} />}
        label={t('kpi.present')}
        value={String(k.present ?? 0)}
        hint={t('kpi.presentHint', { present: k.present ?? 0, expected })}
      />

      <StatTile
        icon={<TriangleAlert aria-hidden="true" size={18} strokeWidth={1.75} />}
        badge={
          k.unexcused > 0 ? (
            <Pill
              tone="danger"
              icon={<TriangleAlert aria-hidden="true" size={12} strokeWidth={2.25} />}
              label={t('kpi.unexcused', { count: k.unexcused })}
            />
          ) : null
        }
        label={t('kpi.absent')}
        value={String(k.absent ?? 0)}
        hint={t('kpi.absentHint')}
      />
    </div>
  );
}

/** Small pill on a tile's head row; the visible label stays short. */
const TONES = {
  neutral: 'bg-surface-sunken text-text-muted',
  success: 'bg-success-soft text-success-text',
  warning: 'bg-warning-soft text-warning-text',
  danger: 'bg-danger-soft text-danger-text',
};

function Pill({ tone = 'neutral', icon, label, srText }) {
  return (
    <span
      className={`rounded-pill inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold ${
        TONES[tone] ?? TONES.neutral
      }`}
    >
      {icon}
      <span className="tabular">{label}</span>
      {srText ? <span className="sr-only">{srText}</span> : null}
    </span>
  );
}
