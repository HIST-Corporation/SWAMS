import { useState } from 'react';
import { FilePlus2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button, FormField, Input } from '@swams/ui';
import { downloadPersonDocumentFile, saveDownload } from '../api.js';
import { useAddPersonDocument, useDeletePersonDocument } from '../hooks/usePeople.js';

const CONTROL =
  'border-border bg-surface text-text rounded-input h-11 w-full border px-3 text-sm focus-visible:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

export function ProfileDocuments({ person, access, onSaved }) {
  const { t: tp } = useTranslation('people');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState('contract');
  const [expiresAt, setExpiresAt] = useState('');
  const [feedback, setFeedback] = useState(null);
  const [fileError, setFileError] = useState(null);
  const add = useAddPersonDocument();
  const remove = useDeletePersonDocument();

  if (!access.canSeeDocuments) {
    return <p className="text-text-muted text-sm">{tp('profile.documents.denied')}</p>;
  }

  const download = async (doc) => {
    setFileError(null);
    try {
      const blob = await downloadPersonDocumentFile({ id: person.id, documentId: doc.id });
      saveDownload(blob, doc.fileName);
    } catch (error) {
      setFileError(error.message);
    }
  };

  const submit = (event) => {
    event.preventDefault();
    if (!name.trim() || add.isPending) return;
    setFeedback(null);
    add.mutate(
      { id: person.id, name: name.trim(), category, expiresAt: expiresAt || null },
      {
        onSuccess: () => {
          setName('');
          setExpiresAt('');
          setAdding(false);
          onSaved?.(tp('profile.documents.added'));
        },
        onError: (error) => setFeedback(error.message),
      },
    );
  };

  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-text-faint text-xs font-semibold uppercase tracking-wide">
          {tp('profile.documents.title')}
        </h3>
        {access.canEdit ? (
          <Button size="sm" variant="secondary" onClick={() => setAdding((value) => !value)}>
            <FilePlus2 aria-hidden="true" size={15} />
            {tp('profile.documents.add')}
          </Button>
        ) : null}
      </div>

      <p className="text-text-faint text-xs">{tp('profile.documents.metadataNote')}</p>

      {adding ? (
        <form onSubmit={submit} className="border-border bg-surface grid gap-3 rounded-card border p-4 sm:grid-cols-3">
          <FormField label={tp('profile.documents.name')} required>
            {({ id }) => (
              <Input id={id} value={name} onChange={(event) => setName(event.target.value)} />
            )}
          </FormField>
          <FormField label={tp('profile.documents.category')}>
            {({ id }) => (
              <select
                id={id}
                className={CONTROL}
                value={category}
                onChange={(event) => setCategory(event.target.value)}
              >
                {['contract', 'identity', 'certificate', 'policy', 'other'].map((key) => (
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
          {feedback ? (
            <p role="alert" className="text-danger-text sm:col-span-3 text-sm">
              {feedback}
            </p>
          ) : null}
          <div className="flex gap-2 sm:col-span-3">
            <Button type="submit" size="sm" loading={add.isPending}>
              {tp('profile.documents.save')}
            </Button>
            <Button type="button" size="sm" variant="quiet" onClick={() => setAdding(false)}>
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
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
