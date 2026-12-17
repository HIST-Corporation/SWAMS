import { useState } from 'react';
import { Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, ErrorState, Input, Label, Skeleton } from '@swams/ui';
import { formatDateAd, formatMoney } from '@swams/i18n';
import { useOrgCompensation, useStaff, useUpdateStaffPayment } from '../hooks/usePayroll.js';
import { PayrollDialog } from './PayrollDialog.jsx';

/** HR's staff directory: everyone on payroll with how they're paid (org scope only). */
export function EmployeesTab() {
  const { t, i18n } = useTranslation('payroll');
  const [query, setQuery] = useState('');
  const [openId, setOpenId] = useState(null);
  const [form, setForm] = useState({ bankAccount: '', paymentMethod: 'bank_transfer', basic: '' });
  const [saveError, setSaveError] = useState(null);
  const staff = useStaff();
  const updatePayment = useUpdateStaffPayment();
  const compensation = useOrgCompensation({ enabled: openId !== null });
  const locale = i18n.language === 'ne' ? 'ne' : 'en';

  // The org read returns every entry; this dialog shows the open person's own.
  const history = compensation.history
    .filter((entry) => entry.employeeId === openId)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  if (staff.isLoading) return <Skeleton block className="h-64 rounded-card" />;
  if (staff.error) {
    return (
      <ErrorState
        message={staff.error.message}
        requestId={staff.error.requestId}
        onRetry={staff.refetch}
      />
    );
  }

  const q = query.trim().toLowerCase();
  const rows = staff.rows.filter(
    (row) => !q || row.name.toLowerCase().includes(q) || (row.email ?? '').toLowerCase().includes(q),
  );

  const updating = updatePayment.isPending;

  const openUpdate = (row) => {
    setOpenId(row.id);
    setSaveError(null);
    setForm({
      bankAccount: row.bankAccount ?? '',
      paymentMethod: row.paymentMethod ?? 'bank_transfer',
      basic: row.compensation?.basic != null ? String(row.compensation.basic) : '',
    });
  };

  // A salary on its own is a valid change; the bank account stays as it was.
  const canSave = form.bankAccount.trim() !== '' || Number(form.basic) > 0;

  const savePayment = async () => {
    if (updating || !openId || !canSave) return;
    const input = { paymentMethod: form.paymentMethod };
    if (form.bankAccount.trim() !== '') input.bankAccount = form.bankAccount.trim();
    if (form.basic.trim() !== '') input.basic = Number(form.basic);
    try {
      await updatePayment.mutateAsync({ id: openId, input });
      setOpenId(null);
    } catch (error) {
      setSaveError(error);
    }
  };
  return (
    <div className="grid gap-4">
      <label className="grid max-w-[20rem] gap-1">
        <span className="text-text-muted text-xs font-medium">{t('staff.search')}</span>
        <span className="relative">
          <Search
            aria-hidden="true"
            size={15}
            className="text-text-faint pointer-events-none absolute top-1/2 left-3 -translate-y-1/2"
          />
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t('staff.searchPlaceholder')}
            className="pl-9"
          />
        </span>
      </label>

      <div className="border-border relative min-w-0 overflow-x-auto rounded-card border">
        <table className="w-full min-w-[48rem] border-collapse text-sm">
          <caption className="sr-only">{t('staff.title')}</caption>
          <thead>
            <tr className="bg-surface-sunken border-border border-b">
              {['employee', 'designation', 'basic', 'bankAccount', 'paymentMethod', 'active'].map((key) => (
                <th key={key} scope="col" className="text-text-muted px-4 py-2.5 text-left font-medium">
                  {t(`staff.col.${key}`)}
                </th>
              ))}
              <th scope="col" className="px-4 py-2.5 text-right whitespace-nowrap">
                {t('staff.updatePayment')}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} className="border-border border-b last:border-0">
                <th scope="row" className="px-4 py-3 text-left font-normal whitespace-nowrap">
                  {row.name} {row.initials ? `(${row.initials})` : ''}
                </th>
                <td className="px-4 py-3 whitespace-nowrap">
                  {t(`nav.job.${row.jobTitle}`, { defaultValue: row.jobTitle }) || '—'}
                </td>
                <td className="tabular px-4 py-3 whitespace-nowrap">
                  {row.compensation?.basic != null ? formatMoney(row.compensation.basic, { locale }) : '—'}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">{row.bankAccount ?? '—'}</td>
                <td className="px-4 py-3 whitespace-nowrap">
                  {t(`staff.paymentMethod.${row.paymentMethod}`, { defaultValue: row.paymentMethod })}
                </td>
                <td className="px-4 py-3">
                  <span className={`inline-flex h-5 w-5 items-center justify-center rounded-full text-xs ${row.active ? 'bg-success-soft text-success-text' : 'bg-border text-text-muted'}`}>
                    {row.active ? '●' : '○'}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  <Button
                    size="sm"
                    variant="outline"
                    className="whitespace-nowrap"
                    disabled={updating}
                    onClick={() => openUpdate(row)}
                  >
                    {t('staff.updatePayment')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {rows.length === 0 ? <p className="text-text-muted text-sm">{t('staff.empty')}</p> : null}

      {openId ? (
        <PayrollDialog
          title={t('staff.updatePayment')}
          hint={t('staff.updatePaymentHint')}
          onClose={() => setOpenId(null)}
          footer={
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setOpenId(null)}
                disabled={updating}
              >
                {t('staff.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={savePayment}
                disabled={updating || !canSave}
              >
                {t('staff.save')}
              </Button>
            </div>
          }
        >
          {saveError ? (
            <div role="alert" className="text-text-danger grid gap-1">
              <p className="text-sm">{t('staff.saveFailed')}</p>
              <p className="text-text-muted text-sm">{saveError.message}</p>
            </div>
          ) : null}
          <div className="grid gap-3">
            <div className="grid gap-1">
              <Label htmlFieldName="staff-basic">{t('staff.basicLabel')}</Label>
              <Input
                id="staff-basic"
                type="number"
                min="1"
                step="1"
                inputMode="numeric"
                value={form.basic}
                onChange={(event) => setForm({ ...form, basic: event.target.value })}
                placeholder={t('staff.basicPlaceholder')}
                disabled={updating}
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFieldName="staff-bank-account">{t('staff.bankAccountLabel')}</Label>
              <Input
                id="staff-bank-account"
                value={form.bankAccount}
                onChange={(event) => setForm({ ...form, bankAccount: event.target.value })}
                placeholder={t('staff.bankAccountPlaceholder')}
                disabled={updating}
              />
            </div>
            <div className="grid gap-1">
              <Label htmlFieldName="staff-payment-method">{t('staff.paymentMethodLabel')}</Label>
              <select
                id="staff-payment-method"
                value={form.paymentMethod}
                onChange={(event) => setForm({ ...form, paymentMethod: event.target.value })}
                disabled={updating}
                className="border-border bg-surface text-text rounded-input h-10 border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow"
              >
                {Object.entries(t('staff.paymentMethod', { returnObjects: true })).map(([key, label]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </select>
            </div>
            <div className="border-border grid gap-1 border-t pt-3">
              <h3 className="text-text-faint text-xs font-medium uppercase">
                {t('compensation.history')}
              </h3>
              {compensation.isLoading ? (
                <p className="text-text-muted text-sm">{t('staff.loadingHistory')}</p>
              ) : null}
              {!compensation.isLoading && history.length === 0 ? (
                <p className="text-text-muted text-sm">{t('compensation.historyEmpty')}</p>
              ) : null}
              <ul className="grid gap-1 text-sm">
                {history.map((entry) => (
                  <li key={entry.id} className="flex flex-wrap justify-between gap-2">
                    <span className="tabular">
                      {formatMoney(Number(entry.from), { locale })}
                      {' → '}
                      {formatMoney(Number(entry.to ?? entry.from), { locale })}
                    </span>
                    <span className="text-text-muted">
                      {formatDateAd(new Date(entry.createdAt), { locale })}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </PayrollDialog>
      ) : null}
    </div>
  );
}
