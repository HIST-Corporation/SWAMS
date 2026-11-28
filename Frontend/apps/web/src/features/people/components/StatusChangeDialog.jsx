import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, FormField, Input, Textarea } from '@swams/ui';
import { useChangePersonStatus } from '../hooks/usePeople.js';

/** Transitions the API accepts, mirrored so the UI never offers a refused move. */
const NEXT = {
  active: ['on_leave', 'notice', 'former', 'archived'],
  on_leave: ['active', 'notice', 'former'],
  notice: ['former', 'active'],
  former: ['archived', 'active'],
  archived: [],
};

/**
 * Employment lifecycle change (notice, resignation, termination, archive).
 * Sensitive moves require a reason — the API refuses them without one — and no
 * transition deletes history: the record keeps its attendance, leave and payroll.
 */
export function StatusChangeDialog({ open, person, onClose, onSaved }) {
  const { t } = useTranslation('people');
  const options = NEXT[person?.status] ?? [];
  const [status, setStatus] = useState(options[0] ?? '');
  const [reason, setReason] = useState('');
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().slice(0, 10));
  const [feedback, setFeedback] = useState(null);
  const change = useChangePersonStatus();

  if (!open || !person) return null;

  const sensitive = ['notice', 'former', 'archived'].includes(status);
  const reasonMissing = sensitive && reason.trim().length === 0;

  const submit = (event) => {
    event.preventDefault();
    if (reasonMissing || change.isPending || !status) return;
    setFeedback(null);
    change.mutate(
      { id: person.id, status, reason: reason.trim(), effectiveDate },
      {
        onSuccess: () => {
          onSaved?.(t('lifecycle.saved'));
          onClose();
        },
        onError: (error) => setFeedback(error.message),
      },
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[var(--overlay)] p-4">
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="status-dialog-title"
        onSubmit={submit}
        className="bg-bg border-border my-8 grid w-full max-w-[32rem] gap-3 rounded-card border p-5 shadow-2"
      >
        <h2 id="status-dialog-title" className="text-md">
          {t('lifecycle.title', { name: person.name })}
        </h2>
        <p className="text-text-muted text-sm">{t('lifecycle.hint')}</p>

        <FormField label={t('lifecycle.newStatus')} required>
          {({ id }) => (
            <select
              id={id}
              value={status}
              onChange={(event) => setStatus(event.target.value)}
              className="border-border bg-surface text-text rounded-input h-11 w-full border px-3 text-sm"
            >
              {options.map((option) => (
                <option key={option} value={option}>
                  {t(`status.${option}`)}
                </option>
              ))}
            </select>
          )}
        </FormField>

        <FormField label={t('lifecycle.effectiveDate')}>
          {({ id }) => (
            <Input
              id={id}
              type="date"
              value={effectiveDate}
              onChange={(event) => setEffectiveDate(event.target.value)}
            />
          )}
        </FormField>

        <FormField
          label={t('lifecycle.reason')}
          error={reasonMissing ? t('lifecycle.reasonRequired') : undefined}
          required={sensitive}
        >
          {({ id }) => (
            <Textarea
              id={id}
              rows={3}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              placeholder={t('lifecycle.reasonPlaceholder')}
            />
          )}
        </FormField>

        {feedback ? (
          <p role="alert" className="text-danger-text text-sm">
            {feedback}
          </p>
        ) : null}

        <div className="flex flex-wrap gap-2">
          <Button type="submit" size="sm" loading={change.isPending} disabled={reasonMissing}>
            {t('lifecycle.confirm')}
          </Button>
          <Button type="button" size="sm" variant="quiet" onClick={onClose}>
            {t('actions.cancel', { ns: 'common' })}
          </Button>
        </div>
      </form>
    </div>
  );
}
