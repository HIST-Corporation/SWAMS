import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, FormField, Input, Skeleton } from '@swams/ui';
import { usePayrollSettings, useSavePayrollSettings } from '../hooks/usePayroll.js';

/**
 * Payroll policy. Rates are demo configuration; the copy says so. The form is
 * mounted only once settings exist, so its initial state is the server value
 * and no effect has to copy it in.
 */
export function SettingsTab({ canManage }) {
  const { t } = useTranslation('payroll');
  const { settings, isLoading, error } = usePayrollSettings();
  const save = useSavePayrollSettings();

  if (isLoading) return <Skeleton block className="h-48 rounded-card" />;
  if (error) return <ErrorState message={error.message} requestId={error.requestId} />;
  if (!settings) return null;

  return <SettingsForm settings={settings} save={save} canManage={canManage} t={t} />;
}

function SettingsForm({ settings, save, canManage, t }) {
  const [values, setValues] = useState({
    frequency: settings.frequency,
    payDay: settings.payDay,
    requireApproval: settings.workflow.requireApproval,
    autoLockOnPublish: settings.workflow.autoLockOnPublish,
  });
  const [status, setStatus] = useState(null);

  const submit = (event) => {
    event.preventDefault();
    setStatus(null);
    save.mutate(
      {
        frequency: values.frequency,
        payDay: Number(values.payDay),
        workflow: {
          requireApproval: values.requireApproval,
          autoLockOnPublish: values.autoLockOnPublish,
        },
      },
      {
        onSuccess: () => setStatus({ tone: 'success', text: t('settings.saved') }),
        onError: (error) => setStatus({ tone: 'error', text: error.message }),
      },
    );
  };

  const toggle = (key) => (event) => setValues((v) => ({ ...v, [key]: event.target.checked }));

  return (
    <form onSubmit={submit} className="grid gap-4">
      <p className="text-text-faint text-xs">{t('settings.sampleNote')}</p>

      <div className="bg-surface border-border grid gap-3 rounded-card border p-4 sm:grid-cols-2">
        <FormField label={t('settings.frequency')}>
          {({ id }) => (
            <select
              id={id}
              className="border-border bg-surface text-text rounded-input h-11 w-full border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow"
              value={values.frequency}
              onChange={(event) => setValues((v) => ({ ...v, frequency: event.target.value }))}
            >
              {['monthly', 'biweekly', 'weekly'].map((key) => (
                <option key={key} value={key}>
                  {t(`settings.frequencies.${key}`)}
                </option>
              ))}
            </select>
          )}
        </FormField>
        <FormField
          label={t('settings.payDay')}
          error={values.payDay < 1 || values.payDay > 31 ? t('settings.errors.payDay') : undefined}
        >
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="number"
              min={1}
              max={31}
              aria-describedby={describedBy || undefined}
              invalid={invalid}
              value={values.payDay}
              onChange={(event) => setValues((v) => ({ ...v, payDay: event.target.value }))}
            />
          )}
        </FormField>
      </div>

      <fieldset className="bg-surface border-border grid gap-2 rounded-card border p-4">
        <legend className="text-text-muted text-xs font-medium">{t('settings.workflowPolicy')}</legend>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-primary"
            checked={values.requireApproval}
            onChange={toggle('requireApproval')}
          />
          {t('settings.requireApproval')}
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="accent-primary"
            checked={values.autoLockOnPublish}
            onChange={toggle('autoLockOnPublish')}
          />
          {t('settings.autoLock')}
        </label>
      </fieldset>

      <section className="bg-surface border-border rounded-card border p-4">
        <h3 className="text-text-faint mb-2 text-xs font-semibold uppercase tracking-wide">
          {t('settings.payGroups')}
        </h3>
        <ul className="text-sm">
          {settings.payGroups.map((group) => (
            <li key={group.id} className="flex justify-between py-1">
              <span>{group.name}</span>
              <span className="text-text-faint">
                {t(`settings.frequencies.${group.frequency}`)}
                {' \u00b7 '}
                {t('settings.payDayValue', { day: group.payDay })}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {status ? (
        <p
          role={status.tone === 'error' ? 'alert' : 'status'}
          className={status.tone === 'error' ? 'text-danger-text text-sm' : 'text-success-text text-sm'}
        >
          {status.text}
        </p>
      ) : null}

      {canManage ? (
        <div>
          <Button type="submit" size="sm" loading={save.isPending}>
            {t('settings.save')}
          </Button>
        </div>
      ) : (
        <p className="text-text-muted text-sm">{t('workspace.readOnly')}</p>
      )}
    </form>
  );
}
