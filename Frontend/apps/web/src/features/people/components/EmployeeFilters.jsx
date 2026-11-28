import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Input } from '@swams/ui';

const CONTROL =
  'border-border bg-surface text-text rounded-input h-10 border px-3 text-sm focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/** Search + department/team/status/type filters. State lives in the URL page. */
export function EmployeeFilters({ value, meta, onChange, onReset }) {
  const { t } = useTranslation('people');
  const set = (key) => (event) => onChange({ ...value, [key]: event.target.value });
  const filtered = Object.values(value).some(Boolean);

  return (
    <form
      className="border-border bg-surface grid gap-3 rounded-card border p-4 md:grid-cols-2 xl:grid-cols-5"
      onSubmit={(event) => event.preventDefault()}
      aria-label={t('directory.filtersLabel')}
    >
      <label className="grid gap-1 xl:col-span-1">
        <span className="text-text-muted text-xs font-medium">{t('directory.search')}</span>
        <span className="relative">
          <Search
            aria-hidden="true"
            size={15}
            className="text-text-faint pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
          />
          <Input
            value={value.q}
            onChange={set('q')}
            placeholder={t('directory.searchPlaceholder')}
            className="pl-9"
          />
        </span>
      </label>

      <FilterSelect
        label={t('directory.dept')}
        value={value.dept}
        onChange={set('dept')}
        options={(meta?.departments ?? []).map((key) => ({
          value: key,
          label: t(`departments.${key}`, { defaultValue: key }),
        }))}
        allLabel={t('directory.all')}
      />
      <FilterSelect
        label={t('directory.team')}
        value={value.team}
        onChange={set('team')}
        options={(meta?.teams ?? []).map((team) => ({ value: team, label: team }))}
        allLabel={t('directory.all')}
      />
      <FilterSelect
        label={t('directory.status')}
        value={value.status}
        onChange={set('status')}
        options={(meta?.statuses ?? []).map((key) => ({ value: key, label: t(`status.${key}`) }))}
        allLabel={t('directory.all')}
      />
      <FilterSelect
        label={t('directory.type')}
        value={value.type}
        onChange={set('type')}
        options={(meta?.employmentTypes ?? []).map((key) => ({
          value: key,
          label: t(`employmentType.${key}`),
        }))}
        allLabel={t('directory.all')}
      />

      {filtered ? (
        <div className="md:col-span-2 xl:col-span-5">
          <button
            type="button"
            onClick={onReset}
            className="text-primary text-sm font-medium underline"
          >
            {t('directory.clear')}
          </button>
        </div>
      ) : null}
    </form>
  );
}

function FilterSelect({ label, value, onChange, options, allLabel }) {
  return (
    <label className="grid gap-1">
      <span className="text-text-muted text-xs font-medium">{label}</span>
      <select className={CONTROL} value={value} onChange={onChange}>
        <option value="">{allLabel}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
