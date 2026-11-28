import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useToast } from '@swams/ui';
import { useToggleChecklistItem } from './usePeople.js';

/**
 * Shared tick behaviour for the register and the profile tab: one item at a
 * time, a confirmation toast on success and the API's message on failure.
 */
export function useChecklistToggle() {
  const { t } = useTranslation('people');
  const { toast } = useToast();
  const [pendingKey, setPendingKey] = useState(null);
  const toggle = useToggleChecklistItem();

  const toggleItem = (checklist, item, done) => {
    if (toggle.isPending) return;
    setPendingKey(item.key);
    toggle.mutate(
      { checklistId: checklist.id, itemKey: item.key, done },
      {
        onSuccess: () => toast({ title: t('checklists.toastUpdated'), variant: 'success' }),
        onError: (failure) =>
          toast({ title: failure.message ?? t('checklists.toastFailed'), variant: 'danger' }),
        onSettled: () => setPendingKey(null),
      },
    );
  };

  return { pendingKey, toggleItem };
}
