import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge, Button, ErrorState, Input, Skeleton } from '@swams/ui';
import { downloadChangeRequestFile, saveDownload } from '../api.js';
import { useChangeRequests, useDecideChangeRequest } from '../hooks/usePeople.js';
import { requestSummary } from '../pages/MyRecordPage.jsx';

/**
 * HR queue: staff requests for a salary, bank account or document change.
 * Approving applies the change; rejecting only records the decision.
 */
export function StaffRequestsPanel() {
  const { t, i18n } = useTranslation('people');
  const locale = i18n.language === 'ne' ? 'ne' : 'en';
  const { rows, isLoading, error, refetch } = useChangeRequests({ scope: 'org', status: 'pending' });
  const decide = useDecideChangeRequest();
  const [notes, setNotes] = useState({});
  const [failure, setFailure] = useState(null);

  if (isLoading) return <Skeleton block className="h-32 rounded-card" />;
  if (error) {
    return <ErrorState message={error.message} requestId={error.requestId} onRetry={refetch} />;
  }
  if (rows.length === 0) {
    return <p className="text-text-muted text-sm">{t('staffRequests.empty')}</p>;
  }

  const act = (id, decision) => {
    setFailure(null);
    decide.mutate(
      { id, decision, note: notes[id] ?? '' },
      {
        onSuccess: () => setNotes((prev) => ({ ...prev, [id]: '' })),
        onError: (error_) => setFailure(error_.message),
      },
    );
  };

  const download = async (request) => {
    setFailure(null);
    try {
      const blob = await downloadChangeRequestFile(request.id);
      saveDownload(blob, request.fileName);
    } catch (error_) {
      setFailure(error_.message);
    }
  };

  return (
    <div className="grid gap-3">
      {failure ? (
        <p role="alert" className="text-danger-text text-sm">
          {failure}
        </p>
      ) : null}
      <ul className="divide-border border-border divide-y rounded-card border">
        {rows.map((request) => (
          <li key={request.id} className="grid gap-2 px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium">{request.employee.name}</p>
                <p className="text-text-muted text-sm">{requestSummary(request, t, locale)}</p>
                {request.note ? (
                  <p className="text-text-faint text-xs">{request.note}</p>
                ) : null}
                {request.fileName ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-text-faint text-xs">
                      {t('requests.file', { name: request.fileName })}
                    </p>
                    <Button
                      type="button"
                      size="sm"
                      variant="quiet"
                      onClick={() => download(request)}
                    >
                      {t('requests.download')}
                    </Button>
                  </div>
                ) : null}
              </div>
              <Badge tone="warning">{t(`requests.kind.${request.kind}`)}</Badge>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                aria-label={t('staffRequests.noteLabel')}
                className="max-w-xs"
                value={notes[request.id] ?? ''}
                onChange={(event) =>
                  setNotes((prev) => ({ ...prev, [request.id]: event.target.value }))
                }
                placeholder={t('staffRequests.notePlaceholder')}
                disabled={decide.isPending}
              />
              <Button
                size="sm"
                onClick={() => act(request.id, 'approve')}
                disabled={decide.isPending}
              >
                {t('staffRequests.approve')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => act(request.id, 'reject')}
                disabled={decide.isPending}
              >
                {t('staffRequests.reject')}
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
