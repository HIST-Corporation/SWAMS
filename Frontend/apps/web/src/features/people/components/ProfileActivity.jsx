import { useTranslation } from 'react-i18next';

/** The employee's own lifecycle trail — joined, confirmed, status changes. */
export function ProfileActivity({ person, t }) {
  const { i18n } = useTranslation('people');
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';

  if (person.history.length === 0) {
    return <p className="text-text-muted text-sm">{t('profile.activity.empty')}</p>;
  }

  return (
    <ol className="border-border bg-surface divide-border divide-y rounded-card border">
      {person.history.map((entry) => (
        <li key={entry.id} className="px-4 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-sm font-medium">
              {t(`profile.activity.${entry.summaryKey}`, {
                from: entry.from ? t(`status.${entry.from}`) : '',
                to: entry.to ? t(`status.${entry.to}`) : '',
                name: entry.name ?? '',
                item: entry.itemKey ? t(`checklists.items.${entry.itemKey}`) : '',
                type: entry.checklistType ? t(`checklists.types.${entry.checklistType}`) : '',
              })}
            </p>
            <time dateTime={entry.date} className="text-text-faint tabular text-xs">
              {new Date(entry.date).toLocaleDateString(locale)}
            </time>
          </div>
          <p className="text-text-faint mt-0.5 text-xs">
            {t('profile.activity.by', { name: entry.actor })}
            {entry.reason ? ` · ${entry.reason}` : ''}
          </p>
        </li>
      ))}
    </ol>
  );
}
