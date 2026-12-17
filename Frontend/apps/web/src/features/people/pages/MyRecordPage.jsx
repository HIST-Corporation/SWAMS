import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, ErrorState, FormField, Input, PageHeader, Skeleton } from '@swams/ui';
import { formatDateAd, formatMoney } from '@swams/i18n';
import {
  documentFileError,
  downloadChangeRequestFile,
  downloadPersonDocumentFile,
  saveDownload,
} from '../api.js';
import { useAttachChangeRequestFile, useCreateChangeRequest, useMyRecord } from '../hooks/usePeople.js';

const KINDS = ['salary', 'bank_account', 'document', 'personal'];
const CATEGORIES = ['contract', 'identity', 'certificate', 'policy', 'other'];
const STATUS_TONE = { pending: 'warning', approved: 'success', rejected: 'danger' };
const CONTROL =
  'border-border bg-surface text-text rounded-input w-full border px-3 py-2 text-sm focus-visible:border-primary focus-visible:outline-none';

/** Consistent select styling: proper right padding for dropdown arrow, professional look. */
const SELECT_CONTROL =
  'border-border bg-surface text-text rounded-input w-full border px-3 pr-12 text-sm focus-visible:border-primary focus-visible:outline-none appearance-none cursor-pointer select-arrow';

const Row = ({ label, children }) => (
  <div className="border-border grid gap-0.5 border-b py-2.5 last:border-0 sm:grid-cols-[12rem_minmax(0,1fr)]">
    <dt className="text-text-faint text-xs">{label}</dt>
    <dd className="text-sm">{children === null || children === undefined || children === '' ? '—' : children}</dd>
  </div>
);

const RETRY_KEY = 'swams.myRecord.pendingRetry';

/** A failed upload retry survives a reload in this browser tab. */
function readStoredRetry() {
  try {
    const raw = sessionStorage.getItem(RETRY_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw);
    return value && typeof value.id === 'string' ? value : null;
  } catch {
    return null;
  }
}

function storeRetry(value) {
  try {
    if (value) sessionStorage.setItem(RETRY_KEY, JSON.stringify(value));
    else sessionStorage.removeItem(RETRY_KEY);
  } catch {
    // Storage can be unavailable; retry still works until the page reloads.
  }
}

/** What a request asks for, in one line. */
export function requestSummary(request, t, locale) {
  const payload = request.payload ?? {};
  if (request.kind === 'salary') {
    return t('requests.summary.salary', { amount: formatMoney(Number(payload.basic), { locale }) });
  }
  if (request.kind === 'bank_account') {
    return t('requests.summary.bankAccount', { account: payload.bankAccount ?? '—' });
  }
  if (request.kind === 'personal') {
    return requestSummaryPersonal(payload, t);
  }
  return t('requests.summary.document', {
    name: payload.name ?? '—',
    category: t(`documents.categories.${payload.category ?? 'other'}`, { defaultValue: payload.category }),
  });
}

export function requestSummaryPersonal(payload, t) {
  const parts = [];
  if (payload.phone) parts.push(t('requests.summary.phone', { phone: payload.phone }));
  if (payload.address) parts.push(t('requests.summary.address', { address: payload.address }));
  if (payload.dateOfBirth) parts.push(t('requests.summary.dob', { date: payload.dateOfBirth }));
  if (payload.citizenshipNo) parts.push(t('requests.summary.citizenship', { id: payload.citizenshipNo }));
  if (payload.panNo) parts.push(t('requests.summary.pan', { id: payload.panNo }));
  if (payload.emergencyName) parts.push(t('requests.summary.emergencyName', { name: payload.emergencyName }));
  if (payload.emergencyPhone) parts.push(t('requests.summary.emergencyPhone', { phone: payload.emergencyPhone }));
  return parts.length ? parts.join(' · ') : t('requests.summary.personal');
}

/**
 * `/my-record` — the employee's own details, salary and documents, and the
 * place to ask HR for a change. Staff never edit these fields themselves:
 * every change goes to HR as a request and HR approves or rejects it.
 */
export function MyRecordPage() {
  const { t, i18n } = useTranslation('people');
  const locale = i18n.language === 'ne' ? 'ne' : 'en';
  const { record, isLoading, error, refetch } = useMyRecord();
  const create = useCreateChangeRequest();
  const attach = useAttachChangeRequestFile();
  const fileInputRef = useRef(null);
  const [kind, setKind] = useState('salary');
  const [file, setFile] = useState(null);
  const [basic, setBasic] = useState('');
  const [bankAccount, setBankAccount] = useState('');
  const [docName, setDocName] = useState('');
  const [category, setCategory] = useState('contract');
  const [expiresAt, setExpiresAt] = useState('');
  const [note, setNote] = useState('');
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [dateOfBirth, setDateOfBirth] = useState('');
  const [citizenshipNo, setCitizenshipNo] = useState('');
  const [panNo, setPanNo] = useState('');
  const [emergencyName, setEmergencyName] = useState('');
  const [emergencyPhone, setEmergencyPhone] = useState('');
  const [pendingRetry, setPendingRetry] = useState(readStoredRetry);
  const [feedback, setFeedback] = useState(null);

  const rememberRetry = (value) => {
    setPendingRetry(value);
    storeRetry(value);
  };

  // After a reload the record tells us whether the saved request still needs a
  // file. A decided request, another user or a request with a file clears it.
  const activeRetry = (() => {
    if (!record || !pendingRetry) return null;
    const match = record.requests.find((row) => row.id === pendingRetry.id);
    const valid =
      pendingRetry.personId === record.person.id &&
      match?.kind === 'document' &&
      match.status === 'pending' &&
      !match.fileName;
    return valid ? pendingRetry : null;
  })();

  useEffect(() => {
    if (record && pendingRetry && !activeRetry) storeRetry(null);
  }, [record, pendingRetry, activeRetry]);

  if (isLoading) {
    return (
      <div className="mx-auto grid max-w-page gap-4" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton block className="h-40 rounded-card" />
        <Skeleton block className="h-56 rounded-card" />
      </div>
    );
  }
  if (error) {
    return <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} />;
  }
  if (!record) return null;

  const { person, compensation, documents, requests } = record;
  const busy = create.isPending || attach.isPending;
  // A saved retry is always a document request, even after a reload where the
  // form starts on its default kind.
  const formKind = activeRetry ? 'document' : kind;

  const payloadFor = () => {
    if (formKind === 'salary') return { basic: Number(basic) };
    if (formKind === 'bank_account') return { bankAccount: bankAccount.trim() };
    if (formKind === 'personal') {
      return {
        phone: phone.trim(),
        address: address.trim(),
        dateOfBirth: dateOfBirth || null,
        citizenshipNo: citizenshipNo.trim(),
        panNo: panNo.trim(),
        emergencyName: emergencyName.trim(),
        emergencyPhone: emergencyPhone.trim(),
      };
    }
    return { name: docName.trim(), category, expiresAt: expiresAt || null };
  };
  const canSubmit =
    Boolean(activeRetry) ||
    (formKind === 'salary' && Number(basic) > 0) ||
    (formKind === 'bank_account' && bankAccount.trim() !== '') ||
    (formKind === 'document' && docName.trim() !== '') ||
    (formKind === 'personal' &&
      (phone.trim() || address.trim() || dateOfBirth || citizenshipNo.trim() || panNo.trim() || emergencyName.trim() || emergencyPhone.trim()));

  const pickFile = (event) => {
    const chosen = event.target.files?.[0] ?? null;
    const problem = documentFileError(chosen);
    if (problem) {
      setFile(null);
      event.target.value = '';
      setFeedback(t(`documents.file${problem === 'too_large' ? 'TooLarge' : 'Type'}`));
      return;
    }
    setFeedback(null);
    setFile(chosen);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!canSubmit || busy) return;
    setFeedback(null);

    // A document request was already saved but its file upload failed. Retry
    // the file on that same request instead of sending a second request.
    if (activeRetry) {
      if (!file) {
        setFeedback(t('myRecord.chooseFileToRetry'));
        return;
      }
      try {
        await attach.mutateAsync({ id: activeRetry.id, file });
      } catch (failure) {
        if (failure.code === 'conflict' || failure.code === 'not_found') {
          rememberRetry(null);
          setFeedback(t('myRecord.retryClosed'));
        } else {
          setFeedback(`${t('myRecord.uploadFailed')} ${failure.message}`);
        }
        return;
      }
      setBasic('');
      setBankAccount('');
      setDocName('');
      setExpiresAt('');
      setNote('');
      setFile(null);
      rememberRetry(null);
      setKind('document');
      if (fileInputRef.current) fileInputRef.current.value = '';
      setFeedback(t('myRecord.requestSaved'));
      return;
    }

    let request;
    try {
      ({ request } = await create.mutateAsync({
        kind: formKind,
        payload: payloadFor(),
        note: note.trim() || undefined,
      }));
    } catch (failure) {
      setFeedback(failure.message);
      return;
    }

    if (formKind === 'document' && file) {
      try {
        await attach.mutateAsync({ id: request.id, file });
      } catch (failure) {
        rememberRetry({ id: request.id, personId: person.id });
        setFeedback(`${t('myRecord.uploadFailed')} ${failure.message}`);
        return;
      }
    }

    setBasic('');
    setBankAccount('');
    setDocName('');
    setExpiresAt('');
    setNote('');
    setFile(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setFeedback(t('myRecord.requestSaved'));
  };

  const downloadRequestFile = async (request) => {
    setFeedback(null);
    try {
      const blob = await downloadChangeRequestFile(request.id);
      saveDownload(blob, request.fileName);
    } catch (failure) {
      setFeedback(failure.message);
    }
  };

  const downloadDocument = async (doc) => {
    setFeedback(null);
    try {
      const blob = await downloadPersonDocumentFile({ id: person.id, documentId: doc.id });
      saveDownload(blob, doc.fileName);
    } catch (failure) {
      setFeedback(failure.message);
    }
  };

  return (
    <div className="mx-auto grid max-w-page gap-5">
      <PageHeader title={t('myRecord.title')} sub={t('myRecord.subtitle')} />

      <section className="bg-surface border-border grid gap-3 rounded-card border p-5 sm:grid-cols-3">
        <div>
          <p className="text-text-faint text-xs">{t('profile.employeeId')}</p>
          <p className="text-sm">{person.employeeNo ?? '—'}</p>
        </div>
        <div>
          <p className="text-text-faint text-xs">{t('myRecord.email')}</p>
          <p className="text-sm">{person.email}</p>
        </div>
        <div>
          <p className="text-text-faint text-xs">{t('myRecord.joined')}</p>
          <p className="text-sm">
            {person.joinDate ? formatDateAd(new Date(person.joinDate), { locale }) : '—'}
          </p>
        </div>
        <div>
          <p className="text-text-faint text-xs">{t('myRecord.basic')}</p>
          <p className="tabular text-sm font-medium">
            {compensation ? formatMoney(Number(compensation.basic), { locale }) : '—'}
          </p>
        </div>
        <div>
          <p className="text-text-faint text-xs">{t('myRecord.bankAccount')}</p>
          <p className="tabular text-sm">{person.bankAccount ?? '—'}</p>
        </div>
      </section>

      <section className="bg-surface border-border grid gap-3 rounded-card border p-5 sm:grid-cols-2">
        <h2 className="text-md sm:col-span-2">{t('myRecord.personalTitle')}</h2>
        <div className="sm:col-span-2">
          <Row label={t('profile.phone')}>{person.phone ?? '—'}</Row>
        </div>
        <div className="sm:col-span-2">
          <Row label={t('profile.address')}>{person.address ?? '—'}</Row>
        </div>
        <div className="sm:col-span-2">
          <Row label={t('profile.personal.dob')}>{person.personal?.dateOfBirth ?? '—'}</Row>
        </div>
        <div className="sm:col-span-2">
          <Row label={t('profile.personal.citizenship')}>{person.personal?.citizenshipNo ?? '—'}</Row>
        </div>
        <div className="sm:col-span-2">
          <Row label={t('profile.personal.pan')}>{person.personal?.panNo ?? '—'}</Row>
        </div>
        <div className="sm:col-span-2">
          <Row label={t('profile.personal.emergencyName')}>{person.personal?.emergencyName ?? '—'}</Row>
        </div>
        <div className="sm:col-span-2">
          <Row label={t('profile.personal.emergencyPhone')}>{person.personal?.emergencyPhone ?? '—'}</Row>
        </div>
      </section>

      <section className="bg-surface border-border grid gap-3 rounded-card border p-5">
        <h2 className="text-md">{t('myRecord.documentsTitle')}</h2>
        {documents.length === 0 ? (
          <p className="text-text-muted text-sm">{t('profile.documents.empty')}</p>
        ) : (
          <ul className="divide-border border-border divide-y rounded-card border">
            {documents.map((doc) => (
              <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                <div>
                  <p className="text-sm font-medium">{doc.name}</p>
                  <p className="text-text-faint text-xs">
                    {t(`documents.categories.${doc.category}`, { defaultValue: doc.category })}
                    {' · '}
                    {formatDateAd(new Date(doc.uploadedAt), { locale })}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <p className="text-text-faint text-xs">
                    {doc.expiresAt
                      ? t('profile.documents.expiry', { date: doc.expiresAt })
                      : t('profile.documents.noExpiry')}
                  </p>
                  {doc.fileName ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="quiet"
                      onClick={() => downloadDocument(doc)}
                    >
                      {t('requests.download')}
                    </Button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="bg-surface border-border grid gap-4 rounded-card border p-5">
        <div>
          <h2 className="text-md">{t('myRecord.requestTitle')}</h2>
          <p className="text-text-muted text-sm">{t('myRecord.requestHint')}</p>
        </div>
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          {activeRetry ? null : (
            <FormField label={t('myRecord.kindLabel')} required>
              {({ id }) => (
                <select
                  id={id}
                  className={SELECT_CONTROL}
                  value={formKind}
                  onChange={(event) => setKind(event.target.value)}
                  disabled={busy}
                >
                  {KINDS.map((key) => (
                    <option key={key} value={key}>
                      {t(`requests.kind.${key}`)}
                    </option>
                  ))}
                </select>
              )}
            </FormField>
          )}

          {formKind === 'salary' ? (
            <FormField label={t('myRecord.newSalary')} required>
              {({ id }) => (
                <Input
                  id={id}
                  type="number"
                  min="1"
                  step="1"
                  value={basic}
                  onChange={(event) => setBasic(event.target.value)}
                  disabled={busy}
                />
              )}
            </FormField>
          ) : null}

          {formKind === 'bank_account' ? (
            <FormField label={t('myRecord.newBankAccount')} required>
              {({ id }) => (
                <Input
                  id={id}
                  value={bankAccount}
                  onChange={(event) => setBankAccount(event.target.value)}
                  disabled={busy}
                />
              )}
            </FormField>
          ) : null}

          {formKind === 'document' ? (
            <>
              {activeRetry ? null : (
                <>
                  <FormField label={t('profile.documents.name')} required>
                    {({ id }) => (
                      <Input
                        id={id}
                        value={docName}
                        onChange={(event) => setDocName(event.target.value)}
                        disabled={busy}
                      />
                    )}
                  </FormField>
                  <FormField label={t('profile.documents.category')}>
                    {({ id }) => (
                      <select
                        id={id}
                        className={CONTROL}
                        value={category}
                        onChange={(event) => setCategory(event.target.value)}
                        disabled={busy}
                      >
                        {CATEGORIES.map((key) => (
                          <option key={key} value={key}>
                            {t(`documents.categories.${key}`)}
                          </option>
                        ))}
                      </select>
                    )}
                  </FormField>
                  <FormField label={t('profile.documents.expires')}>
                    {({ id }) => (
                      <Input
                        id={id}
                        type="date"
                        value={expiresAt}
                        onChange={(event) => setExpiresAt(event.target.value)}
                        disabled={busy}
                      />
                    )}
                  </FormField>
                </>
              )}
              <div className="grid gap-1 sm:col-span-2">
                <FormField label={t('documents.fileLabel')}>
                  {({ id }) => (
                    <input
                      id={id}
                      ref={fileInputRef}
                      type="file"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.txt"
                      onChange={pickFile}
                      disabled={busy}
                      className="text-text file:border-border file:bg-surface file:text-text rounded-input w-full text-sm file:mr-3 file:rounded file:border file:px-3 file:py-1.5 file:text-sm"
                    />
                  )}
                </FormField>
                <p className="text-text-faint text-xs">{t('documents.fileHint')}</p>
                {file ? (
                  <p className="text-text-muted text-xs">
                    {t('documents.fileChosen', { name: file.name })}
                  </p>
                ) : null}
              </div>
            </>
          ) : null}

          {formKind === 'personal' ? (
            <>
              <FormField label={t('myRecord.newPhone')}>
                {({ id }) => (
                  <Input
                    id={id}
                    type="tel"
                    value={phone}
                    onChange={(event) => setPhone(event.target.value)}
                    disabled={busy}
                    placeholder={t('myRecord.phonePlaceholder')}
                  />
                )}
              </FormField>
              <FormField label={t('myRecord.newAddress')}>
                {({ id }) => (
                  <Input
                    id={id}
                    value={address}
                    onChange={(event) => setAddress(event.target.value)}
                    disabled={busy}
                    placeholder={t('myRecord.addressPlaceholder')}
                  />
                )}
              </FormField>
              <FormField label={t('profile.personal.dob')}>
                {({ id }) => (
                  <Input
                    id={id}
                    type="date"
                    value={dateOfBirth}
                    onChange={(event) => setDateOfBirth(event.target.value)}
                    disabled={busy}
                  />
                )}
              </FormField>
              <FormField label={t('profile.personal.citizenship')}>
                {({ id }) => (
                  <Input
                    id={id}
                    value={citizenshipNo}
                    onChange={(event) => setCitizenshipNo(event.target.value)}
                    disabled={busy}
                    placeholder={t('myRecord.citizenshipPlaceholder')}
                  />
                )}
              </FormField>
              <FormField label={t('profile.personal.pan')}>
                {({ id }) => (
                  <Input
                    id={id}
                    value={panNo}
                    onChange={(event) => setPanNo(event.target.value)}
                    disabled={busy}
                    placeholder={t('myRecord.panPlaceholder')}
                  />
                )}
              </FormField>
              <FormField label={t('profile.personal.emergencyName')}>
                {({ id }) => (
                  <Input
                    id={id}
                    value={emergencyName}
                    onChange={(event) => setEmergencyName(event.target.value)}
                    disabled={busy}
                    placeholder={t('myRecord.emergencyNamePlaceholder')}
                  />
                )}
              </FormField>
              <FormField label={t('profile.personal.emergencyPhone')}>
                {({ id }) => (
                  <Input
                    id={id}
                    type="tel"
                    value={emergencyPhone}
                    onChange={(event) => setEmergencyPhone(event.target.value)}
                    disabled={busy}
                    placeholder={t('myRecord.emergencyPhonePlaceholder')}
                  />
                )}
              </FormField>
            </>
          ) : null}

          {activeRetry ? null : (
            <div className="sm:col-span-2">
              <FormField label={t('myRecord.note')}>
                {({ id }) => (
                  <textarea
                    id={id}
                    rows={2}
                    className={CONTROL}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                    placeholder={t('myRecord.notePlaceholder')}
                    disabled={busy}
                  />
                )}
              </FormField>
            </div>
          )}

          {feedback ? (
            <p role="status" className="text-text-muted text-sm sm:col-span-2">
              {feedback}
            </p>
          ) : activeRetry ? (
            <p role="status" className="text-text-muted text-sm sm:col-span-2">
              {t('myRecord.retryPending')}
            </p>
          ) : null}

          <div className="sm:col-span-2">
            <Button type="submit" size="sm" loading={busy} disabled={!canSubmit}>
              {t('myRecord.send')}
            </Button>
          </div>
        </form>
      </section>

      <section className="bg-surface border-border grid gap-3 rounded-card border p-5">
        <h2 className="text-md">{t('myRecord.requestsTitle')}</h2>
        {requests.length === 0 ? (
          <p className="text-text-muted text-sm">{t('myRecord.requestsEmpty')}</p>
        ) : (
          <ul className="divide-border border-border divide-y rounded-card border">
            {requests.map((request) => (
              <li key={request.id} className="grid gap-1 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm">{requestSummary(request, t, locale)}</p>
                  <Badge tone={STATUS_TONE[request.status] ?? 'neutral'}>
                    {t(`requests.status.${request.status}`)}
                  </Badge>
                </div>
                {request.note ? <p className="text-text-muted text-xs">{request.note}</p> : null}
                {request.fileName ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-text-faint text-xs">
                      {t('requests.file', { name: request.fileName })}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="quiet"
                      onClick={() => downloadRequestFile(request)}
                    >
                      {t('requests.download')}
                    </Button>
                  </div>
                ) : null}
                {request.reviewNote ? (
                  <p className="text-text-faint text-xs">
                    {t('requests.hrNote', { note: request.reviewNote })}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
