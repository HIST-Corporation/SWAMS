import { useState } from 'react';
import { FileText } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Badge, EmptyState, ErrorState, PageHeader, PreviewNotice, Skeleton } from '@swams/ui';
import { formatDateAd } from '@swams/i18n';
import { mockBacked } from '../../../mocks/index.js';
import { usePersonDocuments } from '../hooks/usePeople.js';

const CATEGORIES = ['contract', 'identity', 'certificate', 'policy', 'other'];

/**
 * `/people/documents` — the document register (HR only). Rows show the attached
 * file name when a staff request uploaded one; otherwise they say there is no
 * file. Expiry is derived from the record's own date, never guessed.
 */
export function PeopleDocumentsPage() {
  const { t, i18n } = useTranslation('people');
  const [category, setCategory] = useState('');
  const documents = usePersonDocuments(category ? { category } : {});
  const locale = i18n.language === 'ne' ? 'ne-NP' : 'en-GB';
  const today = new Date().toISOString().slice(0, 10);

  const expiry = (doc) => {
    if (!doc.expiresAt) return { tone: 'neutral', key: 'noExpiry' };
    if (doc.expiresAt < today) return { tone: 'danger', key: 'expired' };
    return { tone: 'success', key: 'valid' };
  };

  return (
    <div className="mx-auto grid max-w-page gap-6">
      <PageHeader title={t('documents.title')} sub={t('documents.subtitle')} />
      {/* Only a mock build serves sample records, so only it claims to. */}
      {mockBacked ? <PreviewNotice ns="people" bodyKey="documents.sampleBody" /> : null}

      <label className="grid max-w-[16rem] gap-1">
        <span className="text-text-muted text-xs font-medium">{t('documents.category')}</span>
        <select
          className="border-border bg-surface text-text rounded-input h-10 border px-3 text-sm"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="">{t('documents.allCategories')}</option>
          {CATEGORIES.map((key) => (
            <option key={key} value={key}>
              {t(`documents.categories.${key}`)}
            </option>
          ))}
        </select>
      </label>

      {documents.isLoading ? (
        <div className="grid gap-2" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-16 rounded-card" />
          ))}
        </div>
      ) : documents.error ? (
        <ErrorState
          message={documents.error.message}
          requestId={documents.error.requestId}
          onRetry={documents.refetch}
        />
      ) : documents.rows.length === 0 ? (
        <EmptyState
          icon={<FileText aria-hidden="true" size={20} strokeWidth={1.75} />}
          title={t('documents.emptyTitle')}
          body={t('documents.emptyBody')}
        />
      ) : (
        <div className="border-border overflow-x-auto rounded-card border">
          <table className="w-full min-w-[42rem] border-collapse text-sm">
            <caption className="sr-only">{t('documents.title')}</caption>
            <thead>
              <tr className="bg-surface-sunken border-border border-b">
                {['name', 'employee', 'category', 'uploaded', 'expiry'].map((key) => (
                  <th key={key} scope="col" className="text-text-muted px-4 py-2.5 text-left font-medium">
                    {t(`documents.col.${key}`)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {documents.rows.map((doc) => {
                const state = expiry(doc);
                return (
                  <tr key={doc.id} className="border-border border-b last:border-0">
                    <th scope="row" className="px-4 py-3 text-left font-normal">
                      {doc.name}
                      <span className="text-text-faint block text-xs">
                        {doc.fileName ?? t('documents.metadataOnly')}
                      </span>
                    </th>
                    <td className="px-4 py-3">
                      {doc.employee.name}
                      <span className="text-text-faint tabular block text-xs">
                        {doc.employee.employeeId}
                      </span>
                    </td>
                    <td className="px-4 py-3">{t(`documents.categories.${doc.category}`)}</td>
                    <td className="tabular px-4 py-3">
                      {formatDateAd(new Date(doc.uploadedAt), { locale })}
                    </td>
                    <td className="px-4 py-3">
                      <Badge tone={state.tone}>
                        {doc.expiresAt
                          ? `${t(`documents.expiry.${state.key}`)} · ${formatDateAd(
                              new Date(doc.expiresAt),
                              { locale },
                            )}`
                          : t(`documents.expiry.${state.key}`)}
                      </Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
