import { useState } from 'react';
import { Layers } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, Checkbox, EmptyState, ErrorState, FormField, Input, Skeleton } from '@swams/ui';
import {
  useCreateStructure,
  useStructures,
  useUpdateStructure,
} from '../hooks/usePayroll.js';

const EMPTY = { name: '', description: '', effectiveFrom: '', componentIds: ['c_basic'] };

/** Structures group earning/deduction components. One form creates and edits. */
export function StructuresTab({ canManage }) {
  const { t } = useTranslation('payroll');
  const structures = useStructures();
  const create = useCreateStructure();
  const update = useUpdateStructure();
  const [editing, setEditing] = useState(null);
  const [values, setValues] = useState(EMPTY);
  const [feedback, setFeedback] = useState(null);

  if (structures.isLoading) return <Skeleton block className="h-64 rounded-card" />;
  if (structures.error) {
    return (
      <ErrorState
        message={structures.error.message}
        requestId={structures.error.requestId}
        onRetry={structures.refetch}
      />
    );
  }

  const openForm = (structure) => {
    setEditing(structure?.id ?? 'new');
    setFeedback(null);
    setValues(
      structure
        ? {
            name: structure.name,
            description: structure.description ?? '',
            effectiveFrom: structure.effectiveFrom,
            componentIds: [...structure.componentIds],
          }
        : { ...EMPTY, componentIds: ['c_basic'] },
    );
  };

  const toggleComponent = (id) => {
    setValues((current) => ({
      ...current,
      componentIds: current.componentIds.includes(id)
        ? current.componentIds.filter((key) => key !== id)
        : [...current.componentIds, id],
    }));
  };

  const submit = (event) => {
    event.preventDefault();
    setFeedback(null);
    const options = {
      onSuccess: () => {
        setEditing(null);
        setFeedback(t('structures.saved'));
      },
      onError: (error) => setFeedback(error.message),
    };
    if (editing === 'new') create.mutate(values, options);
    else update.mutate({ id: editing, ...values }, options);
  };

  const nameOf = (component) => t(`structures.names.${component.nameKey}`);
  const componentById = (id) => structures.components.find((component) => component.id === id);

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-text-muted text-sm">{t('structures.hint')}</p>
        {canManage ? (
          <Button size="sm" onClick={() => openForm(null)}>
            {t('structures.new')}
          </Button>
        ) : null}
      </div>
      <p className="text-text-faint text-xs">{t('structures.sampleNote')}</p>

      {editing ? (
        <form onSubmit={submit} className="border-border bg-surface grid gap-3 rounded-card border p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField label={t('structures.name')} required>
              {({ id }) => (
                <Input
                  id={id}
                  value={values.name}
                  onChange={(event) => setValues((v) => ({ ...v, name: event.target.value }))}
                />
              )}
            </FormField>
            <FormField label={t('structures.effectiveFrom')} required>
              {({ id }) => (
                <Input
                  id={id}
                  type="date"
                  value={values.effectiveFrom}
                  onChange={(event) => setValues((v) => ({ ...v, effectiveFrom: event.target.value }))}
                />
              )}
            </FormField>
            <FormField label={t('structures.description')}>
              {({ id }) => (
                <Input
                  id={id}
                  value={values.description}
                  onChange={(event) => setValues((v) => ({ ...v, description: event.target.value }))}
                />
              )}
            </FormField>
          </div>

          <fieldset className="grid gap-2">
            <legend className="text-text-muted text-xs font-medium">{t('structures.components')}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {structures.components.map((component) => (
                <label key={component.id} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={values.componentIds.includes(component.id)}
                    onChange={() => toggleComponent(component.id)}
                  />
                  <span>
                    {nameOf(component)}{' '}
                    <span className="text-text-faint text-xs">
                      {`(${t(`structures.kinds.${component.kind}`)})`}
                    </span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          {feedback ? (
            <p role="alert" className="text-danger-text text-sm">
              {feedback}
            </p>
          ) : null}
          <div className="flex gap-2">
            <Button type="submit" size="sm" loading={create.isPending || update.isPending}>
              {t('structures.save')}
            </Button>
            <Button type="button" size="sm" variant="quiet" onClick={() => setEditing(null)}>
              {t('structures.cancel')}
            </Button>
          </div>
        </form>
      ) : null}

      {structures.rows.length === 0 ? (
        <EmptyState
          icon={<Layers aria-hidden="true" size={20} />}
          title={t('structures.empty')}
          body={t('structures.hint')}
        />
      ) : (
        <ul className="divide-border border-border divide-y rounded-card border">
          {structures.rows.map((structure) => (
            <li key={structure.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{structure.name}</p>
                <p className="text-text-faint text-xs">
                  {structure.description}
                  {' \u00b7 '}
                  {t('structures.effective', { date: structure.effectiveFrom })}
                </p>
                <p className="text-text-muted mt-1 text-xs">
                  {structure.componentIds
                    .map((id) => componentById(id))
                    .filter(Boolean)
                    .map(nameOf)
                    .join(' · ')}
                </p>
              </div>
              {canManage ? (
                <Button size="sm" variant="secondary" onClick={() => openForm(structure)}>
                  {t('structures.edit')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {editing === null && feedback ? (
        <p role="status" className="text-success-text text-sm">
          {feedback}
        </p>
      ) : null}
    </div>
  );
}
