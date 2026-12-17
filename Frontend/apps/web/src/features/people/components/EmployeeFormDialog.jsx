import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, FormField, Input } from '@swams/ui';
import { useCreatePerson, useUpdatePerson } from '../hooks/usePeople.js';

const CONTROL =
  'border-border bg-surface text-text focus-visible:border-primary h-11 w-full rounded-input border px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

/** Consistent select styling: proper right padding for dropdown arrow, professional look. */
const SELECT_CONTROL =
  'border-border bg-surface text-text focus-visible:border-primary h-11 w-full rounded-input border px-3 pr-12 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary appearance-none cursor-pointer select-arrow';

const EMPTY = {
  name: '',
  email: '',
  dept: '',
  team: '',
  designationKey: '',
  employmentType: 'full_time',
  status: 'active',
  joinDate: '',
  site: '',
  managerId: '',
};

function toValues(person) {
  if (!person) return EMPTY;
  return {
    name: person.name ?? '',
    email: person.email ?? '',
    dept: person.dept ?? '',
    team: person.team ?? '',
    designationKey: person.designationKey ?? '',
    employmentType: person.employmentType ?? 'full_time',
    status: person.status ?? 'active',
    joinDate: person.joinDate ?? '',
    site: person.site ?? '',
    managerId: person.managerId ?? '',
  };
}

/**
 * Create or edit one employee. Client validation guards the obvious; the mock
 * API owns uniqueness and every other rule, and its message is shown verbatim.
 * The dialog stays open on failure — nothing flashes as saved.
 */
export function EmployeeFormDialog({ open, person, meta, onClose, onSaved }) {
  const { t } = useTranslation('people');
  const { t: tn } = useTranslation('nav');
  const [values, setValues] = useState(() => toValues(person));
  const [errors, setErrors] = useState({});
  const [feedback, setFeedback] = useState(null);
  const [setupUrl, setSetupUrl] = useState('');
  const [setupEmailStatus, setSetupEmailStatus] = useState('');
  const [copied, setCopied] = useState(false);
  const panelRef = useRef(null);

  const create = useCreatePerson();
  const update = useUpdatePerson();
  const busy = create.isPending || update.isPending;
  const editing = Boolean(person);

  useEffect(() => {
    if (!open) return undefined;
    panelRef.current?.querySelector('input, select')?.focus();
    const onKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const set = (key) => (event) =>
    setValues((current) => ({ ...current, [key]: event.target.value }));

  const validate = () => {
    const next = {};
    if (values.name.trim().length < 2) next.name = t('form.errors.name');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email)) next.email = t('form.errors.email');
    if (!values.dept) next.dept = t('form.errors.dept');
    if (!values.designationKey) next.designation = t('form.errors.designation');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.joinDate)) next.joinDate = t('form.errors.joinDate');
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = (event) => {
    event.preventDefault();
    if (busy || !validate()) return;
    setFeedback(null);
    const payload = {
      ...values,
      name: values.name.trim(),
      email: values.email.trim(),
      managerId: values.managerId || null,
    };
    const options = {
      onSuccess: (result) => {
        // A new employee has no password: show the one-time link, open, so HR
        // can copy it. The list refreshes, the dialog stays for the link.
        const token = !editing ? result.setup?.token : null;
        if (token) {
          setSetupUrl(`${window.location.origin}/reset-password?token=${token}`);
          setSetupEmailStatus(result.setup?.emailStatus ?? '');
          onSaved?.(result.person, t('form.savedCreate'), { keepOpen: true });
          return;
        }
        onSaved?.(result.person, editing ? t('form.savedEdit') : t('form.savedCreate'));
      },
      onError: (error) => setFeedback(error.message),
    };
    if (editing) update.mutate({ id: person.id, ...payload }, options);
    else create.mutate(payload, options);
  };

  const field = (labelKey, key, props = {}) => (
    <FormField label={t(`form.${labelKey}`)} error={errors[key]} required={props.required}>
      {({ id, describedBy, invalid }) => (
        <Input
          id={id}
          aria-describedby={describedBy || undefined}
          invalid={invalid}
          value={values[key]}
          onChange={set(key)}
          {...props.input}
        />
      )}
    </FormField>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[var(--overlay)] p-4">
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="employee-form-title"
        className="bg-bg border-border my-8 w-full max-w-[42rem] rounded-card border p-5 shadow-2"
      >
        <header className="mb-4 flex items-start justify-between gap-3">
          <h2 id="employee-form-title" className="text-md">
            {editing ? t('form.editTitle', { name: person.name }) : t('form.createTitle')}
          </h2>
          <button
            type="button"
            aria-label={t('actions.close', { ns: 'common' })}
            onClick={onClose}
            className="text-text-muted hover:text-text rounded-input p-1"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </header>

        {setupUrl ? (
          <div className="grid gap-3">
            <p className="text-sm font-medium">{t('form.inviteTitle')}</p>
            <p className="text-text-muted text-sm">
              {setupEmailStatus === 'sent'
                ? t('form.inviteEmailedBody', { email: values.email })
                : setupEmailStatus === 'queued'
                  ? t('form.inviteQueuedBody', { email: values.email })
                  : t('form.inviteBody')}
            </p>
            <Input readOnly value={setupUrl} aria-label={t('form.inviteTitle')} />
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => {
                  navigator.clipboard?.writeText(setupUrl).then(() => setCopied(true));
                }}
              >
                {copied ? t('form.copied') : t('form.copyLink')}
              </Button>
              <Button type="button" size="sm" variant="quiet" onClick={onClose}>
                {t('form.done')}
              </Button>
            </div>
          </div>
        ) : (
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          {field('name', 'name', { required: true, input: { autoComplete: 'name' } })}
          {field('email', 'email', {
            required: true,
            input: { type: 'email', autoComplete: 'email' },
          })}
          {field('joinDate', 'joinDate', { required: true, input: { type: 'date' } })}

          <FormField label={t('form.dept')} error={errors.dept} required>
            {({ id, describedBy, invalid }) => (
              <select
                id={id}
                aria-describedby={describedBy || undefined}
                aria-invalid={invalid || undefined}
                className={SELECT_CONTROL}
                value={values.dept}
                onChange={set('dept')}
              >
                <option value="">{t('form.choose')}</option>
                {(meta?.departments ?? []).map((dept) => (
                  <option key={dept} value={dept}>
                    {t(`departments.${dept}`, { defaultValue: dept })}
                  </option>
                ))}
              </select>
            )}
          </FormField>

          <FormField label={t('form.team')}>
            {({ id }) => (
              <select id={id} className={SELECT_CONTROL} value={values.team} onChange={set('team')}>
                <option value="">{t('form.choose')}</option>
                {(meta?.teams ?? []).map((team) => (
                  <option key={team} value={team}>
                    {team}
                  </option>
                ))}
              </select>
            )}
          </FormField>

          <FormField label={t('form.designation')} error={errors.designation} required>
            {({ id, describedBy, invalid }) => (
              <select
                id={id}
                aria-describedby={describedBy || undefined}
                aria-invalid={invalid || undefined}
                className={SELECT_CONTROL}
                value={values.designationKey}
                onChange={set('designationKey')}
              >
                <option value="">{t('form.choose')}</option>
                {(meta?.designations ?? []).map((key) => (
                  <option key={key} value={key}>
                    {tn(`job.${key}`)}
                  </option>
                ))}
              </select>
            )}
          </FormField>

          <FormField label={t('form.employmentType')}>
            {({ id }) => (
              <select
                id={id}
                className={SELECT_CONTROL}
                value={values.employmentType}
                onChange={set('employmentType')}
              >
                {(meta?.employmentTypes ?? []).map((type) => (
                  <option key={type} value={type}>
                    {t(`employmentType.${type}`)}
                  </option>
                ))}
              </select>
            )}
          </FormField>

          <FormField label={t('form.site')}>
            {({ id }) => (
              <Input id={id} value={values.site} onChange={set('site')} />
            )}
          </FormField>

          {!editing ? (
            <FormField label={t('form.status')}>
              {({ id }) => (
                <select id={id} className={SELECT_CONTROL} value={values.status} onChange={set('status')}>
                  {(meta?.statuses ?? ['active']).map((status) => (
                    <option key={status} value={status}>
                      {t(`status.${status}`)}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
          ) : null}

          {feedback ? (
            <p role="alert" className="text-danger-text sm:col-span-2 text-sm">
              {feedback}
            </p>
          ) : null}

          <div className="flex flex-wrap gap-2 sm:col-span-2">
            <Button type="submit" size="sm" loading={busy} disabled={busy}>
              {editing ? t('form.save') : t('form.create')}
            </Button>
            <Button type="button" size="sm" variant="quiet" onClick={onClose} disabled={busy}>
              {t('actions.cancel', { ns: 'common' })}
            </Button>
          </div>
        </form>
        )}
      </div>
    </div>
  );
}
