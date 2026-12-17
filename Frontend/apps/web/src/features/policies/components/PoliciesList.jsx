import { useState } from 'react';
import { BookOpen, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, EmptyState, ErrorState, Input, Skeleton, Textarea } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { POLICY_CATEGORIES, POLICY_STATUSES } from '../constants.js';
import { useCreatePolicy, useUpdatePolicy } from '../hooks/usePolicies.js';

const TONES = { draft: 'warning', published: 'success', archived: 'neutral' };
const EMPTY = {
  title: '',
  category: 'conduct',
  version: '1.0',
  effectiveDate: '',
  reviewDue: '',
  summary: '',
};

export function PoliciesList({ policies, isLoading, error, refetch, locale }) {
  const { t } = useTranslation('policies');
  const create = useCreatePolicy();
  const update = useUpdatePolicy();
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [archiving, setArchiving] = useState(null);
  const [reason, setReason] = useState('');

  const rows = policies.filter(
    (policy) => (!category || policy.category === category) && (!status || policy.status === status),
  );
  const set = (key) => (event) => setValues((v) => ({ ...v, [key]: event.target.value }));

  const submit = (event) => {
    event.preventDefault();
    const next = {};
    if (!values.title.trim()) next.title = t('policies.errors.title');
    if (!values.category) next.category = t('policies.errors.category');
    if (!values.effectiveDate) next.effectiveDate = t('policies.errors.effectiveDate');
    if (values.reviewDue && values.reviewDue < values.effectiveDate) {
      next.reviewDue = t('policies.errors.reviewDue');
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setFeedback(null);
    create.mutate(
      { ...values, title: values.title.trim(), summary: values.summary.trim() },
      {
        onSuccess: () => {
          setValues(EMPTY);
          setOpen(false);
          setFeedback({ tone: 'success', text: t('policies.created') });
        },
        onError: (err) => setFeedback({ tone: 'error', text: err.message }),
      },
    );
  };

  const publish = (policy) => {
    setFeedback(null);
    update.mutate(
      { id: policy.id, status: 'published' },
      {
        onSuccess: () => setFeedback({ tone: 'success', text: t('policies.published') }),
        onError: (err) => setFeedback({ tone: 'error', text: err.message }),
      },
    );
  };

  const archive = (policy) => {
    if (!reason.trim()) {
      setFeedback({ tone: 'error', text: t('policies.errors.reason') });
      return;
    }
    setFeedback(null);
    update.mutate(
      { id: policy.id, status: 'archived', reason: reason.trim() },
      {
        onSuccess: () => {
          setArchiving(null);
          setReason('');
          setFeedback({ tone: 'success', text: t('policies.archived') });
        },
        onError: (err) => setFeedback({ tone: 'error', text: err.message }),
      },
    );
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          <label className="grid gap-1">
            <span className="text-text-muted text-xs font-medium">{t('policies.category')}</span>
            <select value={category} onChange={(event) => setCategory(event.target.value)} className="border-border bg-surface rounded-input h-10 border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow">
              <option value="">{t('policies.allCategories')}</option>
              {POLICY_CATEGORIES.map((key) => (
                <option key={key} value={key}>{t(`policies.categories.${key}`)}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-text-muted text-xs font-medium">{t('policies.status')}</span>
            <select value={status} onChange={(event) => setStatus(event.target.value)} className="border-border bg-surface rounded-input h-10 border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow">
              <option value="">{t('policies.allStatuses')}</option>
              {POLICY_STATUSES.map((key) => (
                <option key={key} value={key}>{t(`policies.statuses.${key}`)}</option>
              ))}
            </select>
          </label>
        </div>
        <Button size="sm" onClick={() => setOpen((v) => !v)}>
          <Plus aria-hidden="true" size={15} strokeWidth={1.75} />
          {t('policies.add')}
        </Button>
      </div>

      {feedback ? (
        <p role={feedback.tone === 'error' ? 'alert' : 'status'} className={feedback.tone === 'error' ? 'text-danger-text text-sm' : 'text-success-text text-sm'}>
          {feedback.text}
        </p>
      ) : null}

      {open ? (
        <form onSubmit={submit} noValidate className="border-border bg-surface grid gap-3 rounded-card border p-4 md:grid-cols-2 xl:grid-cols-3">
          <label className="grid gap-1 xl:col-span-2">
            <span className="text-text-muted text-xs font-medium">{t('policies.title')}</span>
            <Input value={values.title} onChange={set('title')} invalid={Boolean(errors.title)} />
          </label>
          <label className="grid gap-1">
            <span className="text-text-muted text-xs font-medium">{t('policies.category')}</span>
            <select value={values.category} onChange={set('category')} className="border-border bg-surface rounded-input h-11 border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow">
              {POLICY_CATEGORIES.map((key) => (
                <option key={key} value={key}>{t(`policies.categories.${key}`)}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1">
            <span className="text-text-muted text-xs font-medium">{t('policies.version')}</span>
            <Input value={values.version} onChange={set('version')} />
          </label>
          <label className="grid gap-1">
            <span className="text-text-muted text-xs font-medium">{t('policies.effectiveDate')}</span>
            <Input type="date" value={values.effectiveDate} onChange={set('effectiveDate')} />
          </label>
          <label className="grid gap-1">
            <span className="text-text-muted text-xs font-medium">{t('policies.reviewDue')}</span>
            <Input type="date" value={values.reviewDue} min={values.effectiveDate || undefined} onChange={set('reviewDue')} />
          </label>
          <label className="grid gap-1 md:col-span-2 xl:col-span-3">
            <span className="text-text-muted text-xs font-medium">{t('policies.summary')}</span>
            <Textarea rows={2} value={values.summary} placeholder={t('policies.summaryPlaceholder')} onChange={set('summary')} />
          </label>
          <div className="flex items-end gap-2 md:col-span-2 xl:col-span-3">
            <Button type="submit" size="sm" loading={create.isPending}>{t('policies.save')}</Button>
            <Button type="button" size="sm" variant="quiet" onClick={() => setOpen(false)}>{t('policies.cancel')}</Button>
          </div>
          {Object.keys(errors).length > 0 ? (
            <p role="alert" className="text-danger-text text-xs md:col-span-2 xl:col-span-3">{Object.values(errors)[0]}</p>
          ) : null}
        </form>
      ) : null}

      {isLoading ? <Skeleton block className="h-40 rounded-card" /> : null}
      {error ? <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} /> : null}
      {!isLoading && !error && rows.length === 0 ? (
        <EmptyState icon={<BookOpen aria-hidden="true" size={20} />} title={t('policies.emptyTitle')} body={t('policies.emptyBody')} />
      ) : null}

      {rows.length > 0 ? (
        <div className="border-border overflow-x-auto rounded-card border">
          <table className="w-full min-w-[52rem] border-collapse text-sm">
            <caption className="sr-only">{t('tabs.policies')}</caption>
            <thead>
              <tr className="border-border bg-surface-sunken border-b">
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('policies.title')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('policies.status')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('policies.owner')}</th>
                <th scope="col" className="px-4 py-2.5 text-left font-medium">{t('policies.effectiveDate')}</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">{t('policies.archive')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((policy) => (
                <tr key={policy.id} className="border-border border-b align-top last:border-0">
                  <th scope="row" className="px-4 py-2.5 text-left font-normal">
                    <span className="block font-medium">{policy.title}</span>
                    <span className="text-text-faint text-xs">
                      {t('policies.meta', { category: t(`policies.categories.${policy.category}`), version: policy.version })}
                    </span>
                    <span className="text-text-muted block max-w-[24rem] text-xs">{policy.summary}</span>
                  </th>
                  <td className="px-4 py-2.5">
                    <Badge tone={TONES[policy.status]}>{t(`policies.statuses.${policy.status}`)}</Badge>
                  </td>
                  <td className="px-4 py-2.5">{policy.owner}</td>
                  <td className="px-4 py-2.5">{formatDateAd(new Date(policy.effectiveDate), { locale })}</td>
                  <td className="px-4 py-2.5 text-right">
                    {policy.status === 'draft' ? (
                      <Button size="sm" variant="secondary" disabled={update.isPending} onClick={() => publish(policy)}>
                        {t('policies.publish')}
                      </Button>
                    ) : null}
                    {policy.status === 'published' ? (
                      archiving?.id === policy.id ? (
                        <div className="grid gap-2 text-left">
                          <label className="grid gap-1">
                            <span className="text-text-muted text-xs">{t('policies.archiveReason')}</span>
                            <Textarea rows={2} value={reason} onChange={(event) => setReason(event.target.value)} />
                          </label>
                          <div className="flex flex-wrap justify-end gap-2">
                            <Button size="sm" variant="danger" loading={update.isPending} onClick={() => archive(policy)}>
                              {t('policies.confirmArchive')}
                            </Button>
                            <Button size="sm" variant="quiet" onClick={() => { setArchiving(null); setReason(''); setFeedback(null); }}>
                              {t('policies.keep')}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button size="sm" variant="quiet" onClick={() => { setArchiving(policy); setReason(''); setFeedback(null); }}>
                          {t('policies.archive')}
                        </Button>
                      )
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
