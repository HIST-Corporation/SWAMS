import { useRef, useState } from 'react';
import { FilePlus2, Pencil } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, FormField, Input } from '@swams/ui';
import { documentFileError, downloadPersonDocumentFile, saveDownload } from '../api.js';
import {
  useAddPersonDocument,
  useAttachPersonDocumentFile,
  useDeletePersonDocument,
  useUpdatePersonDocument,
} from '../hooks/usePeople.js';

/** Consistent select styling: proper right padding for dropdown arrow, professional look. */
const SELECT_CONTROL =
  'border-border bg-surface text-text focus-visible:border-primary h-11 w-full rounded-input border px-3 pr-12 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary appearance-none cursor-pointer select-arrow';

const CATEGORIES = ['contract', 'identity', 'certificate', 'policy', 'other'];
const CONTROL =
  'border-border bg-surface text-text rounded-input h-11 w-full border px-3 text-sm focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

export function ProfileDocuments({ person, access, onSaved }) {
  const { t: tp } = useTranslation('people');
  const [form, setForm] = useState(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('contract');
  const [expiresAt, setExpiresAt] = useState('');
  const [file, setFile] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [fileError, setFileError] = useState(null);
  const fileInputRef = useRef(null);
  const add = useAddPersonDocument();
  const update = useUpdatePersonDocument();
  const attach = useAttachPersonDocumentFile();
  const remove = useDeletePersonDocument();
  const busy = add.isPending || update.isPending || attach.isPending;

  if (!access.canSeeDocuments) {
    return <p className="text-text-muted text-sm">{tp('profile.documents.denied')}</p>;
  }

  const resetFile = () => {
    if (fileInputRef.current) fileInputRef.current.value = '';
    setFile(null);
  };

  const closeForm = () => {
    setForm(null);
    resetFile();
    setFeedback(null);
  };

  const openAdd = () => {
    setForm({ mode: 'add' });
    setName('');
    setCategory('contract');
    setExpiresAt('');
    resetFile();
    setFeedback(null);
    setFileError(null);
  };

  const openEdit = (doc) => {
    setForm({ mode: 'edit', doc });
    setName(doc.name);
    setCategory(doc.category);
    setExpiresAt(doc.expiresAt ?? '');
    resetFile();
    setFeedback(null);
    setFileError(null);
  };

  const pickFile = (event) => {
    const chosen = event.target.files?.[0] ?? null;
    const problem = documentFileError(chosen);
    if (problem) {
      setFile(null);
      event.target.value = '';
      setFileError(tp(`documents.file${problem === 'too_large' ? 'TooLarge' : 'Type'}`));
      return;
    }
    setFileError(null);
    setFile(chosen);
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!form || !name.trim() || busy) return;
    setFeedback(null);
    setFileError(null);
    const fields = { name: name.trim(), category, expiresAt: expiresAt || null };
    try {
      let doc;
      if (form.mode === 'add') {
        ({ document: doc } = await add.mutateAsync({ id: person.id, ...fields }));
      } else {
        doc = form.doc;
        await update.mutateAsync({ id: person.id, documentId: doc.id, ...fields });
      }

      if (file) {
        try {
          await attach.mutateAsync({ id: person.id, documentId: doc.id, file });
        } catch (error) {
          // The document record exists now; keep the form on it so Save retries
          // the file on the same document instead of creating a second one.
          if (form.mode === 'add') setForm({ mode: 'edit', doc });
          setFeedback(`${tp('documents.fileUploadFailed')} ${error.message}`);
          return;
        }
      }

      onSaved?.(tp(form.mode === 'add' ? 'profile.documents.added' : 'profile.documents.updated'));
      closeForm();
    } catch (error) {
      setFeedback(error.message);
    }
  };

  const download = async (doc) => {
    setFileError(null);
    try {
      const blob = await downloadPersonDocumentFile({ id: person.id, documentId: doc.id });
      saveDownload(blob, doc.fileName);
    } catch (error) {
      setFileError(error.message);
    }
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-text-faint text-xs font-semibold uppercase tracking-wide">
          {tp('profile.documents.title')}
        </h3>
        {access.canEdit ? (
          <Button size="sm" variant="secondary" onClick={openAdd}>
            <FilePlus2 aria-hidden="true" size={15} />
            {tp('profile.documents.add')}
          </Button>
        ) : null}
      </div>

      <p className="text-text-faint text-xs">{tp('profile.documents.metadataNote')}</p>

      {form ? (
        <form
          onSubmit={submit}
          className="border-border bg-surface grid gap-3 rounded-card border p-4 sm:grid-cols-3"
        >
          <FormField label={tp('profile.documents.name')} required>
            {({ id }) => (
              <Input id={id} value={name} onChange={(event) => setName(event.target.value)} />
            )}
          </FormField>
          <FormField label={tp('profile.documents.category')}>
            {({ id }) => (
              <select
                id={id}
                className={SELECT_CONTROL}
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                {CATEGORIES.map((key) => (
                  <option key={key} value={key}>
                    {tp(`documents.categories.${key}`)}
                  </option>
                ))}
              </select>
            )}
          </FormField>
          <FormField label={tp('profile.documents.expires')}>
            {({ id }) => (
              <Input
                id={id}
                type="date"
                value={expiresAt}
                onChange={(event) => setExpiresAt(event.target.value)}
              />
            )}
          </FormField>
          <div className="grid gap-1 sm:col-span-3">
            <FormField label={tp('documents.fileLabel')}>
              {({ id }) => (
                <input
                  ref={fileInputRef}
                  id={id}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.txt"
                  onChange={pickFile}
                  disabled={busy}
                  className="text-text file:border-border file:bg-surface file:text-text rounded-input w-full text-sm file:mr-3 file:rounded file:border file:px-3 file:py-1.5 file:text-sm"
                />
              )}
            </FormField>
            <p className="text-text-faint text-xs">{tp('documents.fileHint')}</p>
            {form.mode === 'edit' && form.doc.fileName ? (
              <p className="text-text-faint text-xs">
                {tp('documents.fileCurrent', { name: form.doc.fileName })}
              </p>
            ) : null}
            {file ? (
              <p className="text-text-muted text-xs">
                {tp('documents.fileChosen', { name: file.name })}
              </p>
            ) : null}
          </div>
          {feedback ? (
            <p role="alert" className="text-danger-text text-sm sm:col-span-3">
              {feedback}
            </p>
          ) : null}
          <div className="flex gap-2 sm:col-span-3">
            <Button type="submit" size="sm" loading={busy}>
              {form.mode === 'edit'
                ? tp('profile.documents.saveChanges')
                : tp('profile.documents.save')}
            </Button>
            <Button type="button" size="sm" variant="quiet" disabled={busy} onClick={closeForm}>
              {tp('actions.cancel', { ns: 'common' })}
            </Button>
          </div>
        </form>
      ) : null}

      {fileError ? (
        <p role="alert" className="text-danger-text text-sm">
          {fileError}
        </p>
      ) : null}

      {person.documents.length === 0 ? (
        <p className="text-text-muted text-sm">{tp('profile.documents.empty')}</p>
      ) : (
        <ul className="divide-border border-border divide-y rounded-card border">
          {person.documents.map((doc) => (
            <li key={doc.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
              <div>
                <p className="text-sm font-medium">{doc.name}</p>
                <p className="text-text-faint text-xs">
                  {tp(`documents.categories.${doc.category}`)}
                  {' \u00b7 '}
                  {doc.uploadedAt}
                  {doc.fileName ? ` · ${doc.fileName}` : ''}
                </p>
              </div>
              <div className="flex items-center gap-3">
                {doc.fileName ? (
                  <Button type="button" size="sm" variant="quiet" onClick={() => download(doc)}>
                    {tp('profile.documents.download')}
                  </Button>
                ) : null}
                <p className="text-text-faint text-xs">
                  {doc.expiresAt
                    ? tp('profile.documents.expiry', { date: doc.expiresAt })
                    : tp('profile.documents.noExpiry')}
                </p>
                {access.canEdit ? (
                  <>
                    <Button type="button" size="sm" variant="quiet" onClick={() => openEdit(doc)}>
                      <Pencil aria-hidden="true" size={14} />
                      {tp('profile.documents.edit')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="quiet"
                      loading={remove.isPending}
                      onClick={() =>
                        remove.mutate(
                          { id: person.id, documentId: doc.id },
                          {
                            onSuccess: () => onSaved?.(tp('profile.documents.removed')),
                            onError: (error) => setFileError(error.message),
                          },
                        )
                      }
                    >
                      {tp('profile.documents.remove')}
                    </Button>
                  </>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
