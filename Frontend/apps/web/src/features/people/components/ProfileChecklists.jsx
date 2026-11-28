import { useTranslation } from 'react-i18next';
import { Button, Skeleton, useToast } from '@swams/ui';
import { ChecklistPanel } from './ChecklistPanel.jsx';
import { useChecklistToggle } from '../hooks/useChecklistToggle.js';
import { usePersonChecklists, useStartChecklist } from '../hooks/usePeople.js';

/**
 * The employee's checklists inside the HR profile. Joining and notice start
 * these automatically; here HR can also start the other register explicitly and
 * tick items off without leaving the record.
 */
export function ProfileChecklists({ person, access }) {
  const { t } = useTranslation('people');
  const { toast } = useToast();
  const { rows, isLoading, error, refetch } = usePersonChecklists(person.id);
  const start = useStartChecklist();
  const { pendingKey, toggleItem } = useChecklistToggle();

  if (!access.canEdit) {
    return <p className="text-text-muted text-sm">{t('checklists.profileDenied')}</p>;
  }

  // A record that already started a register is not offered again; a cancelled
  // one (notice withdrawn) is, because the work has to be restarted.
  const startedTypes = rows.filter((row) => row.status !== 'cancelled').map((row) => row.type);
  const startable = ['onboarding', 'offboarding'].filter((type) => !startedTypes.includes(type));

  const onStart = (type) => {
    if (start.isPending) return;
    start.mutate(
      { id: person.id, type },
      {
        onSuccess: () =>
          toast({
            title: t('checklists.toastStarted', { type: t(`checklists.types.${type}`) }),
            variant: 'success',
          }),
        onError: (failure) =>
          toast({ title: failure.message ?? t('checklists.toastFailed'), variant: 'danger' }),
      },
    );
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-text-faint text-xs font-semibold uppercase tracking-wide">
          {t('checklists.profileTitle')}
        </h3>
        <div className="flex flex-wrap gap-2">
          {startable.map((type) => (
            <Button
              key={type}
              size="sm"
              variant="secondary"
              loading={start.isPending && start.variables?.type === type}
              onClick={() => onStart(type)}
            >
              {type === 'onboarding'
                ? t('checklists.startOnboarding')
                : t('checklists.startOffboarding')}
            </Button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <Skeleton block className="h-48 rounded-card" />
      ) : error ? (
        <div className="grid gap-2">
          <p role="alert" className="text-danger-text text-sm">
            {error.message}
          </p>
          <Button size="sm" variant="secondary" onClick={refetch}>
            {t('checklists.retry')}
          </Button>
        </div>
      ) : rows.length === 0 ? (
        <p className="text-text-muted text-sm">{t('checklists.profileEmpty')}</p>
      ) : (
        rows.map((checklist) => (
          <ChecklistPanel
            key={checklist.id}
            checklist={checklist}
            pendingKey={pendingKey}
            onToggle={(item, done) => toggleItem(checklist, item, done)}
          />
        ))
      )}
    </div>
  );
}
