import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, Input } from '@swams/ui';

/**
 * Shows a fresh one-time setup link once. The employee also gets it by email,
 * so HR can copy it only when the email did not go out. The token is not stored
 * anywhere the profile can read again, so the panel says so.
 *
 * @param {{ url: string, email?: string, emailStatus?: string, onClose: () => void }} props
 */
export function SetupLinkDialog({ url, email, emailStatus, onClose }) {
  const { t } = useTranslation('people');
  const [copied, setCopied] = useState(false);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[var(--overlay)] p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="setup-link-title"
        className="bg-bg border-border my-8 grid w-full max-w-[42rem] gap-3 rounded-card border p-5 shadow-2"
      >
        <h2 id="setup-link-title" className="text-md">
          {t('setupLink.title')}
        </h2>
        <p className="text-text-muted text-sm">
          {emailStatus === 'sent'
            ? t('setupLink.emailedBody', { email })
            : emailStatus === 'queued'
              ? t('setupLink.queuedBody', { email })
              : t('setupLink.body')}
        </p>
        <Input readOnly value={url} aria-label={t('setupLink.title')} />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            onClick={() => {
              navigator.clipboard?.writeText(url).then(() => setCopied(true));
            }}
          >
            {copied ? t('setupLink.copied') : t('setupLink.copy')}
          </Button>
          <Button type="button" size="sm" variant="quiet" onClick={onClose}>
            {t('setupLink.done')}
          </Button>
        </div>
      </div>
    </div>
  );
}
