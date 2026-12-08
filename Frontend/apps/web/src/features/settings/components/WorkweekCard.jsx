import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, Skeleton } from '@swams/ui';
import { fetchWorkweek, saveWorkweek } from '../api.js';

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const KEY = ['settings', 'workweek'];

/**
 * The org's working week. The roster marks every other day off, so this is the
 * one place the week is decided; a save replaces it wholesale and reports the
 * week the server stored, never the boxes as they were clicked.
 */
export function WorkweekCard() {
  const { t } = useTranslation('settings');
  const client = useQueryClient();
  const [draft, setDraft] = useState(null);
  const [status, setStatus] = useState(null);
  const week = useQuery({ queryKey: KEY, queryFn: fetchWorkweek, staleTime: 60_000 });
  const saved = week.data?.workdays ?? [];
  const selected = draft ?? saved;

  const save = useMutation({
    mutationFn: saveWorkweek,
    onSuccess: (response) => {
      client.setQueryData(KEY, response);
      setDraft(response.workdays);
      setStatus('saved');
    },
    onError: (error) => setStatus(error.message),
  });

  const toggle = (day) => {
    setStatus(null);
    const next = selected.includes(day) ? selected.filter((key) => key !== day) : [...selected, day];
    setDraft(next);
  };

  if (week.isLoading) return <Skeleton block className="h-40 rounded-card" />;
  if (week.error) {
    return <ErrorState message={week.error.message} requestId={week.error.requestId} onRetry={week.refetch} />;
  }

  return (
    <section
      className="border-border bg-surface rounded-card grid gap-3 border p-4"
      aria-labelledby="settings-workweek-heading"
    >
      <div>
        <h2 id="settings-workweek-heading" className="text-md">
          {t('workweek.title')}
        </h2>
        <p className="text-text-muted text-sm">{t('workweek.hint')}</p>
      </div>

      <fieldset className="m-0 flex flex-wrap gap-2 border-0 p-0">
        <legend className="sr-only">{t('workweek.title')}</legend>
        {DAY_KEYS.map((day) => (
          <label
            key={day}
            className={`flex cursor-pointer items-center gap-2 rounded-input border px-3 py-2 text-sm ${
              selected.includes(day) ? 'border-primary bg-primary-soft' : 'border-border'
            }`}
          >
            <input
              type="checkbox"
              checked={selected.includes(day)}
              onChange={() => toggle(day)}
              className="accent-primary h-4 w-4"
            />
            <span>{t(`workweek.days.${day}`)}</span>
          </label>
        ))}
      </fieldset>

      <div className="flex flex-wrap items-center gap-3">
        <Button size="sm" disabled={save.isPending || selected.length === 0} onClick={() => save.mutate(selected)}>
          {t('workweek.save')}
        </Button>
        {selected.length === 0 ? (
          <p className="text-text-muted text-xs">{t('workweek.pickOne')}</p>
        ) : null}
        {status ? (
          <p role="status" className={`text-sm ${status === 'saved' ? 'text-success-text' : 'text-danger-text'}`}>
            {status === 'saved' ? t('saved') : status}
          </p>
        ) : null}
      </div>
    </section>
  );
}
