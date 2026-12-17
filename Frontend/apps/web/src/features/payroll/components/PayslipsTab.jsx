// @ts-check

import { useState } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, Checkbox, ErrorState, Input, Label, Skeleton, useToast } from '@swams/ui';
import { formatMoney } from '@swams/i18n';
import {
  useOrgPayslips,
  usePayPeriods,
  usePayslip,
  usePayPayslip,
  usePayToBank,
  useUpdateStaffPayment,
} from '../hooks/usePayroll.js';
import { usePeriodLabel } from '../hooks/usePeriodLabel.js';
import { PayrollDialog } from './PayrollDialog.jsx';

export function PayslipsTab() {
  const { t, i18n } = useTranslation('payroll');
  const toast = useToast();
  const payslips = useOrgPayslips();
  const [selectedRows, setSelectedRows] = useState(new Set());

  const toggleRow = (id) => {
    setSelectedRows((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAll = () => {
    if (selectedRows.size === payslips.rows.length) {
      setSelectedRows(new Set());
    } else {
      setSelectedRows(new Set(payslips.rows.map((row) => row.id)));
    }
  };

  const selectedTotal = payslips.rows
    .filter((row) => selectedRows.has(row.id))
    .reduce((sum, row) => sum + (row.totals?.net ?? 0), 0);

  const periods = usePayPeriods();
  const periodName = usePeriodLabel();
  const [openId, setOpenId] = useState(null);
  const [payOpenId, setPayOpenId] = useState(null);
  const [payResult, setPayResult] = useState(null);
  const [payForm, setPayForm] = useState({
    paymentMethod: 'bank_transfer',
    paymentReference: '',
  });
  const payPayslipMutation = usePayPayslip();
  const payToBankMutation = usePayToBank();
  const [bankOpen, setBankOpen] = useState(false);
  const [bankPeriodId, setBankPeriodId] = useState('');
  const [bankReference, setBankReference] = useState('');
  const [bankResult, setBankResult] = useState(null);
  // People the refused run named; each gets a bank account here, not on another tab.
  const [missing, setMissing] = useState([]);
  const [accounts, setAccounts] = useState({});
  const [accountsSaved, setAccountsSaved] = useState(false);
  const [accountError, setAccountError] = useState(null);
  const updateStaff = useUpdateStaffPayment();

  // Only periods that still have a published slip can be paid in one bank run.
  const openPeriods = [
    ...new Set(
      payslips.rows.filter((row) => row.status === 'published').map((row) => row.periodId),
    ),
  ];

  // What the chosen period would pay, so HR can check it before confirming.
  const bankRun = payslips.rows.filter(
    (row) => row.periodId === bankPeriodId && row.status === 'published',
  );
  const bankRunTotal = bankRun.reduce((sum, row) => sum + (row.totals?.net ?? 0), 0);

  const openBankRun = () => {
    setBankPeriodId(openPeriods[0] ?? '');
    setBankReference('');
    setBankResult(null);
    setMissing([]);
    setAccounts({});
    setAccountsSaved(false);
    setAccountError(null);
    setBankOpen(true);
  };

  const saveBankRun = async () => {
    if (payToBankMutation.isPending || !bankPeriodId) return;
    try {
      const result = await payToBankMutation.mutateAsync({
        periodId: bankPeriodId,
        paymentReference: bankReference,
      });
      setBankOpen(false);
      setBankResult({ count: result.count });
      setMissing([]);
    } catch (error) {
      setBankResult({ error });
      const list = Array.isArray(error?.details?.missing) ? error.details.missing : [];
      setMissing(list);
      setAccounts(Object.fromEntries(list.map((person) => [person.id, ''])));
      setAccountsSaved(false);
      setAccountError(null);
    }
  };

  // Save the accounts typed for the named people, then let HR run the payout again.
  const saveAccounts = async () => {
    if (updateStaff.isPending) return;
    const filled = missing.filter((person) => (accounts[person.id] ?? '').trim() !== '');
    if (filled.length === 0) return;
    try {
      for (const person of filled) {
        await updateStaff.mutateAsync({
          id: person.id,
          input: { bankAccount: accounts[person.id].trim() },
        });
      }
      const left = missing.filter((person) => (accounts[person.id] ?? '').trim() === '');
      setMissing(left);
      setAccountError(null);
      if (left.length === 0) {
        setBankResult(null);
        setAccountsSaved(true);
      }
    } catch (error) {
      setAccountError(error);
    }
  };

  const savePayment = async () => {
    if (payPayslipMutation.isPending || !payOpenId) return;
    try {
      const result = await payPayslipMutation.mutateAsync({
        id: payOpenId,
        input: payForm,
      });
      setPayResult(result);
      const row = payslips.rows.find((r) => r.id === payOpenId);
      setPayOpenId(null);
      setPayForm({
        paymentMethod: 'bank_transfer',
        paymentReference: '',
      });
      toast({
        title: t('payment.paid', { employee: row?.employee?.name ?? 'employee' }),
        variant: 'success',
      });
    } catch (error) {
      if (error?.code === 'missing_bank_account') {
        const row = payslips.rows.find((item) => item.id === payOpenId);
        setPayResult({
          error,
          showsBankError: true,
          employeeName: row?.employee?.name ?? 'this employee',
        });
      }
    }
  };

  const locale = i18n.language === 'ne' ? 'ne' : 'en';
  const periodLabel = (periodId) =>
    periodName(periods.rows.find((period) => period.id === periodId), periodId);

  if (payslips.isLoading) return <Skeleton block className="h-64 rounded-card" />;
  if (payslips.error) {
    return (
      <ErrorState
        message={payslips.error.message}
        requestId={payslips.error.requestId}
        onRetry={payslips.refetch}
      />
    );
  }

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-text-faint text-xs">{t('payslips.sampleNote')}</p>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={selectedRows.size > 0 ? 'primary' : 'secondary'}
            disabled={selectedRows.size === 0 || payPayslipMutation.isPending}
            onClick={() => {
              const first = payslips.rows.find((row) => selectedRows.has(row.id));
              if (first) setPayOpenId(first.id);
            }}
          >
            Pay {selectedRows.size} selected
          </Button>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            className="whitespace-nowrap"
            onClick={openBankRun}
            disabled={openPeriods.length === 0}
          >
            {t('payment.payToBank')}
          </Button>
        </div>
      </div>
      {bankResult?.count ? (
        <p role="status" className="text-success-text text-sm">
          {t('payment.batchDone', { count: bankResult.count })}
        </p>
      ) : null}
      <div className="border-border relative min-w-0 overflow-x-auto rounded-card border">
        <table className="w-full min-w-[44rem] border-collapse text-sm">
          <caption className="sr-only">{t('payslips.title')}</caption>
          <thead>
            <tr className="bg-surface-sunken border-border border-b">
              <th scope="col" className="text-text-muted px-4 py-2.5 text-left font-medium">
                <Checkbox
                  size="sm"
                  checked={selectedRows.size === payslips.rows.length && payslips.rows.length > 0}
                  onCheckedChange={toggleAll}
                />
              </th>
              {['employee', 'period', 'gross', 'deductions', 'net', 'status'].map((key) => (
                <th
                  key={key}
                  scope="col"
                  className="text-text-muted px-4 py-2.5 text-left font-medium"
                >
                  {t(`payslips.col.${key}`)}
                </th>
              ))}
              <th scope="col" className="px-4 py-2.5">
                <span className="sr-only">{t('payslips.open')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {payslips.rows.map((row) => (
              <tr key={row.id} className={`border-border border-b last:border-0 ${selectedRows.has(row.id) ? 'bg-primary-soft' : ''}`}>
                <td className="px-4 py-3 whitespace-nowrap">
                  <Checkbox
                    size="sm"
                    checked={selectedRows.has(row.id)}
                    onCheckedChange={() => toggleRow(row.id)}
                  />
                </td>
                <th scope="row" className="px-4 py-3 text-left font-normal whitespace-nowrap">
                  {row.employee?.name ?? '—'}
                </th>
                <td className="px-4 py-3 whitespace-nowrap">{periodLabel(row.periodId)}</td>
                <td className="tabular px-4 py-3 whitespace-nowrap">
                  {formatMoney(row.totals.gross, { locale })}
                </td>
                <td className="tabular px-4 py-3 whitespace-nowrap">
                  {formatMoney(row.totals.deductions, { locale })}
                </td>
                <td className="tabular px-4 py-3 font-medium whitespace-nowrap">
                  {formatMoney(row.totals.net, { locale })}
                </td>
                <td className="px-4 py-3">
                  <Badge tone={row.status === 'published' ? 'success' : 'neutral'}>
                    {t(`payslips.status.${row.status}`)}
                  </Badge>
                </td>
                <td className="px-4 py-3 text-right">
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="whitespace-nowrap"
                      onClick={() => setOpenId(row.id)}
                    >
                      {t('payslips.open')}
                    </Button>
                    {row.status === 'published' ? (
                      <Button
                        size="sm"
                        variant="primary"
                        className="whitespace-nowrap"
                        disabled={
                          payPayslipMutation.isPending &&
                          payOpenId !== null &&
                          payOpenId !== row.id
                        }
                        onClick={() => {
                          setPayOpenId(row.id);
                          setPayForm({ paymentMethod: 'bank_transfer', paymentReference: '' });
                          setPayResult(null);
                        }}
                      >
                        {t('payment.confirm')}
                      </Button>
                    ) : row.status === 'paid' ? (
                      <span className="text-success-text text-xs">{t('payment.status.paid')}</span>
                    ) : null}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {payslips.rows.length === 0 ? (
        <p className="text-text-muted text-sm">{t('payslips.empty')}</p>
      ) : null}

      {openId ? (
        <PayslipPreview
          id={openId}
          onClose={() => setOpenId(null)}
          locale={locale}
          periodLabel={periodLabel}
        />
      ) : null}

      {payOpenId ? (
        <PayrollDialog
          title={t('payment.heading')}
          hint={t('payment.hint')}
          onClose={() => setPayOpenId(null)}
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPayOpenId(null)}
                disabled={payPayslipMutation.isPending}
              >
                {t('payment.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={savePayment}
                disabled={payPayslipMutation.isPending || !payForm.paymentReference}
              >
                {t('payment.confirm')}
              </Button>
            </div>
          }
        >
          {payResult?.showsBankError ? (
            <div role="alert" className="text-text-danger grid gap-2">
              <p className="text-sm">{t('payment.missingBankAccount')}</p>
              <p className="text-text-muted text-sm">
                {t('payment.updateBankAccount', { employee: payResult.employeeName })}
              </p>
            </div>
          ) : null}
          <div className="grid gap-3">
            <div className="grid gap-1">
              <Label htmlFieldName="payslip-payment-method">{t('payment.method')}</Label>
              <select
                id="payslip-payment-method"
                value={payForm.paymentMethod}
                onChange={(event) => setPayForm({ ...payForm, paymentMethod: event.target.value })}
                disabled={payPayslipMutation.isPending}
                className="border-border bg-surface text-text rounded-input h-10 border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow"
              >
                {Object.entries(t('staff.paymentMethod', { returnObjects: true })).map(
                  ([key, label]) => (
                    <option key={key} value={key}>
                      {label}
                    </option>
                  ),
                )}
              </select>
            </div>
            <div className="grid gap-1">
              <Label htmlFieldName="payslip-payment-reference">{t('payment.reference')}</Label>
              <Input
                id="payslip-payment-reference"
                value={payForm.paymentReference}
                onChange={(event) =>
                  setPayForm({ ...payForm, paymentReference: event.target.value })
                }
                placeholder={t('payment.referencePlaceholder')}
                disabled={payPayslipMutation.isPending}
              />
            </div>
          </div>
        </PayrollDialog>
      ) : null}
      {bankOpen ? (
        <PayrollDialog
          title={t('payment.batchTitle')}
          hint={t('payment.batchHint')}
          onClose={() => setBankOpen(false)}
          footer={
            <div className="flex flex-wrap justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setBankOpen(false)}
                disabled={payToBankMutation.isPending}
              >
                {t('payment.cancel')}
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={saveBankRun}
                disabled={payToBankMutation.isPending || !bankReference || !bankPeriodId}
              >
                {t('payment.confirm')}
              </Button>
            </div>
          }
        >
          {bankResult?.error ? (
            <div role="alert" className="text-text-danger grid gap-2">
              <p className="text-sm">
                {bankResult.error.code === 'missing_bank_account'
                  ? t('payment.batchMissingBankAccount')
                  : bankResult.error.message}
              </p>
              {bankResult.error.code === 'missing_bank_account' ? (
                <p className="text-text-muted text-sm">{bankResult.error.message}</p>
              ) : null}
            </div>
          ) : null}
          {accountsSaved ? (
            <p role="status" className="text-success-text text-sm">
              {t('payment.accountsSaved')}
            </p>
          ) : null}
          {missing.length > 0 ? (
            <div className="bg-surface-sunken border-border grid gap-2 rounded-card border p-3">
              {missing.map((person) => (
                <div key={person.id} className="grid gap-1">
                  <Label htmlFieldName={`bank-account-${person.id}`}>
                    {t('payment.bankAccountFor', { employee: person.name })}
                  </Label>
                  <Input
                    id={`bank-account-${person.id}`}
                    value={accounts[person.id] ?? ''}
                    onChange={(event) =>
                      setAccounts({ ...accounts, [person.id]: event.target.value })
                    }
                    placeholder={t('payment.bankAccountPlaceholder')}
                    disabled={updateStaff.isPending}
                  />
                </div>
              ))}
              <div>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={saveAccounts}
                  disabled={
                    updateStaff.isPending ||
                    missing.every((person) => !(accounts[person.id] ?? '').trim())
                  }
                >
                  {t('payment.saveAccounts')}
                </Button>
              </div>
              {accountError ? (
                <p role="alert" className="text-text-danger text-sm">
                  {accountError.message}
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="grid gap-3">
            <div className="grid gap-1">
              <Label htmlFieldName="pay-to-bank-period">{t('payment.batchPeriod')}</Label>
              <select
                id="pay-to-bank-period"
                value={bankPeriodId}
                onChange={(event) => {
                  // A refusal names people of the period it ran for; drop it on a switch.
                  setBankPeriodId(event.target.value);
                  setMissing([]);
                  setBankResult(null);
                  setAccountsSaved(false);
                }}
                disabled={payToBankMutation.isPending}
                className="border-border bg-surface text-text rounded-input h-10 border px-3 text-sm"
              >
                {openPeriods.map((id) => (
                  <option key={id} value={id}>
                    {periodLabel(id)}
                  </option>
                ))}
              </select>
            </div>
            <p role="status" className="text-text-muted text-sm">
              {t('payment.batchSummary', {
                count: bankRun.length,
                amount: formatMoney(bankRunTotal, { locale }),
              })}
            </p>
            <div className="grid gap-1">
              <Label htmlFieldName="pay-to-bank-reference">{t('payment.reference')}</Label>
              <Input
                id="pay-to-bank-reference"
                value={bankReference}
                onChange={(event) => setBankReference(event.target.value)}
                placeholder={t('payment.referencePlaceholder')}
                disabled={payToBankMutation.isPending}
              />
            </div>
          </div>
        </PayrollDialog>
      ) : null}
    </div>
  );
}

function PayslipPreview({ id, onClose, locale, periodLabel }) {
  const { t } = useTranslation('payroll');
  const { payslip, isLoading, error } = usePayslip(id);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[var(--overlay)] p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="payslip-title"
        className="bg-bg border-border my-8 grid w-full max-w-[36rem] gap-3 rounded-card border p-5 shadow-2"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="payslip-title" className="text-md">
            {t('payslips.preview')}
          </h2>
          <button
            type="button"
            aria-label={t('payslips.close')}
            onClick={onClose}
            className="text-text-muted hover:text-text rounded-input p-1"
          >
            <X aria-hidden="true" size={16} />
          </button>
        </div>

        {isLoading ? <Skeleton block className="h-40 rounded-card" /> : null}
        {error ? <ErrorState message={error.message} requestId={error.requestId} /> : null}
        {payslip ? (
          <>
            <p className="text-sm">
              <strong>{payslip.employee?.name ?? 'Unknown'}</strong>
              {' · '}
              {periodLabel(payslip.periodId)}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <h3 className="text-text-faint mb-1 text-xs uppercase">
                  {t('payslips.earnings')}
                </h3>
                <ul className="text-sm">
                  {payslip.earnings.map((line) => (
                    <li key={line.code} className="flex justify-between py-0.5">
                      <span>
                        {t(`structures.names.${codeKey(line.code)}`, {
                          defaultValue: line.code,
                        })}
                      </span>
                      <span className="tabular">{formatMoney(line.amount, { locale })}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-text-faint mb-1 text-xs uppercase">
                  {t('payslips.deductionLines')}
                </h3>
                <ul className="text-sm">
                  {payslip.deductions.map((line) => (
                    <li key={line.code} className="flex justify-between py-0.5">
                      <span>
                        {t(`structures.names.${codeKey(line.code)}`, {
                          defaultValue: line.code,
                        })}
                      </span>
                      <span className="tabular">{formatMoney(line.amount, { locale })}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <dl className="border-border grid gap-1 border-t pt-3 text-sm">
              <div className="flex justify-between">
                <dt>{t('payslips.gross')}</dt>
                <dd className="tabular">{formatMoney(payslip.totals.gross, { locale })}</dd>
              </div>
              <div className="flex justify-between">
                <dt>{t('payslips.deductions')}</dt>
                <dd className="tabular">{formatMoney(payslip.totals.deductions, { locale })}</dd>
              </div>
              <div className="flex justify-between font-semibold">
                <dt>{t('payslips.net')}</dt>
                <dd className="tabular">{formatMoney(payslip.totals.net, { locale })}</dd>
              </div>
            </dl>
            <p className="text-text-faint text-xs">{t('payslips.pdfNote')}</p>
          </>
        ) : null}
        <Button size="sm" variant="secondary" onClick={onClose}>
          {t('payslips.close')}
        </Button>
      </div>
    </div>
  );
}

/** Structure components that have a translated name. */
const COMPONENT_KEYS = new Set([
  'basic',
  'hra',
  'festival',
  'pfEmployee',
  'pfEmployer',
  'cit',
  'incomeTax',
]);

/**
 * Payslip line codes → the structure component name keys. The API stores
 * camelCase codes (`pfEmployee`), but older rows may use snake_case
 * (`pf_employee`); both reach the same name.
 */
function codeKey(code) {
  const camel = String(code ?? '').replace(/_([a-z])/g, (_, letter) => letter.toUpperCase());
  return COMPONENT_KEYS.has(camel) ? camel : (code ?? '');
}
