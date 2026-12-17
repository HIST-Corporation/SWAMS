import { useState } from 'react';
import { FilePlus2, Plus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, EmptyState, ErrorState, Input, Skeleton, Textarea } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { POLICY_CATEGORIES } from '../constants.js';
import { useCreateTemplate } from '../hooks/usePolicies.js';

const EMPTY = { name: '', category: 'conduct', description: '' };

export function TemplatesPanel({ templates, isLoading, error, refetch, locale }) {
  const { t } = useTranslation('policies');
  const create = useCreateTemplate();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);

  const set = (key) => (event) => setValues((v) => ({ ...v, [key]: event.target.value }));

  const submit = (event) => {
    event.preventDefault();
    const next = {};
    if (!values.name.trim()) next.name = t('templates.errors.name');
    if (!values.category) next.category = t('templates.errors.category');
    if (!values.description.trim()) next.description = t('templates.errors.description');
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    setFeedback(null);
    create.mutate(
      { ...values, name: values.name.trim(), description: values.description.trim() },
      {
        onSuccess: () => {
          setValues(EMPTY);
          setOpen(false);
          setFeedback({ tone: 'success', text: t('templates.created') });
        },
        onError: (err) => setFeedback({ tone: 'error', text: err.message }),
      },
    );
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-text-muted text-sm">{t('tabs.templates')}</p>
        <Button size="sm" onClick={() => setOpen((v) => !v)}>
          <Plus aria-hidden="true" size={15} strokeWidth={1.75} />
          {t('templates.add')}
        </Button>
      </div>

      {feedback ? (
        <p role={feedback.tone === 'error' ? 'alert' : 'status'} className={feedback.tone === 'error' ? 'text-danger-text text-sm' : 'text-success-text text-sm'}>
          {feedback.text}
        </p>
      ) : null}

      {open ? (
        <form onSubmit={submit} noValidate className="border-border bg-surface grid gap-3 rounded-card border p-4 md:grid-cols-3">
          <label className="grid gap-1">
            <span className="text-text-muted text-xs font-medium">{t('templates.name')}</span>
            <Input value={values.name} onChange={set('name')} invalid={Boolean(errors.name)} />
          </label>
          <label className="grid gap-1">
            <span className="text-text-muted text-xs font-medium">{t('templates.category')}</span>
            <select value={values.category} onChange={set('category')} className="border-border bg-surface rounded-input h-11 border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow">
              {POLICY_CATEGORIES.map((key) => (
                <option key={key} value={key}>{t(`policies.categories.${key}`)}</option>
              ))}
            </select>
          </label>
          <label className="grid gap-1 md:col-span-3">
            <span className="text-text-muted text-xs font-medium">{t('templates.description')}</span>
            <Textarea rows={2} value={values.description} placeholder={t('templates.descriptionPlaceholder')} onChange={set('description')} />
          </label>
          <div className="flex items-end gap-2 md:col-span-3">
            <Button type="submit" size="sm" loading={create.isPending}>{t('templates.save')}</Button>
            <Button type="button" size="sm" variant="quiet" onClick={() => setOpen(false)}>{t('templates.cancel')}</Button>
          </div>
          {Object.keys(errors).length > 0 ? (
            <p role="alert" className="text-danger-text text-xs md:col-span-3">{Object.values(errors)[0]}</p>
          ) : null}
        </form>
      ) : null}

      {isLoading ? <Skeleton block className="h-40 rounded-card" /> : null}
      {error ? <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} /> : null}
      {!isLoading && !error && templates.length === 0 ? (
        <EmptyState icon={<FilePlus2 aria-hidden="true" size={20} />} title={t('templates.emptyTitle')} body={t('templates.emptyBody')} />
      ) : null}

      <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
        {templates.map((template) => (
          <li key={template.id} className="bg-surface border-border rounded-card grid content-start gap-2 border p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h3 className="text-sm font-medium">{template.name}</h3>
              <Badge tone="info">{t(`policies.categories.${template.category}`)}</Badge>
            </div>
            <p className="text-text-muted text-sm">{template.description}</p>
            <p className="text-text-faint text-xs">
              {t('templates.updated', { date: formatDateAd(new Date(template.updatedAt), { locale }) })}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
