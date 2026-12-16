import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, ErrorState, FormField, Input, PageHeader, Skeleton } from '@swams/ui';
import { formatDateAd, formatMoney } from '@swams/i18n';
import {
  DOCUMENT_FILE_TYPES,
  MAX_DOCUMENT_BYTES,
  downloadChangeRequestFile,
  downloadPersonDocumentFile,
  saveDownload,
} from '../api.js';
import { useAttachChangeRequestFile, useCreateChangeRequest, useMyRecord } from '../hooks/usePeople.js';

const KINDS = ['salary', 'bank_account', 'document'];
const CATEGORIES = ['contract', 'identity', 'certificate', 'policy', 'other'];
const STATUS_TONE = { pending: 'warning', approved: 'success', rejected: 'danger' };
const CONTROL =
  'border-border bg-surface text-text rounded-input w-full border px-3 py-2 text-sm focus-visible:border-primary focus-visible:outline-none';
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
  return t('requests.summary.document', {
    name: payload.name ?? '—',
    category: t(`documents.categories.${payload.category ?? 'other'}`, { defaultValue: payload.category }),
  });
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
    return { name: docName.trim(), category, expiresAt: expiresAt || null };
  };
  const canSubmit =
    Boolean(activeRetry) ||
    (formKind === 'salary' && Number(basic) > 0) ||
    (formKind === 'bank_account' && bankAccount.trim() !== '') ||
    (formKind === 'document' && docName.trim() !== '');

  const pickFile = (event) => {
    const chosen = event.target.files?.[0] ?? null;
    if (chosen && chosen.size > MAX_DOCUMENT_BYTES) {
      setFile(null);
      event.target.value = '';
      setFeedback(t('myRecord.fileTooLarge'));
      return;
    }
    if (chosen && !DOCUMENT_FILE_TYPES.includes(chosen.type)) {
      setFile(null);
      event.target.value = '';
      setFeedback(t('myRecord.fileType'));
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
                  className={CONTROL}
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
                <FormField label={t('myRecord.fileLabel')}>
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
                <p className="text-text-faint text-xs">{t('myRecord.fileHint')}</p>
                {file ? (
                  <p className="text-text-muted text-xs">
                    {t('myRecord.fileChosen', { name: file.name })}
                  </p>
                ) : null}
              </div>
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
