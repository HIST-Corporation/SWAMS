import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

/** Everything a keyboard can land on inside the panel. */
const FOCUSABLE = 'button, input, select, textarea, [href]';

/**
 * The payroll dialogs' shared shell: a centred card over the dimmed page.
 *
 * One place owns the parts every modal needs — `role="dialog"`, the title as
 * `aria-labelledby`, Escape and a press outside to close, Tab cycling inside
 * the panel, focus moved to the first field on open and handed back to the
 * button that opened it on close. The page behind stops scrolling meanwhile.
 * The staff and payslip dialogs only describe their fields.
 *
 * @param {{ title: string, hint?: string, onClose: () => void, children: React.ReactNode, footer: React.ReactNode }} props
 */
export function PayrollDialog({ title, hint, onClose, children, footer }) {
  const { t } = useTranslation('payroll');
  const dialogRef = useRef(null);
  const returnFocusRef = useRef(null);

  // APG dialog: focus moves in on open and goes back to the opener on close.
  useEffect(() => {
    returnFocusRef.current = document.activeElement;
    const panel = dialogRef.current;
    const firstField = panel?.querySelector('input, select, textarea');
    (firstField ?? panel?.querySelector(FOCUSABLE))?.focus();

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      const opener = returnFocusRef.current;
      if (opener && document.contains(opener)) opener.focus();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
        return;
      }
      if (event.key !== 'Tab' || !dialogRef.current) return;
      const focusable = [...dialogRef.current.querySelectorAll(FOCUSABLE)].filter(
        (node) => !node.disabled,
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    // A press outside the card dismisses it; `mousedown` matches the other
    // disclosures, and `contains` keeps a press inside from closing it.
    const onMouseDown = (event) => {
      if (!dialogRef.current?.contains(event.target)) onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onMouseDown);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[var(--overlay)] p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="payroll-dialog-title"
        aria-describedby={hint ? 'payroll-dialog-hint' : undefined}
        className="bg-bg border-border my-8 grid w-full max-w-md gap-3 rounded-card border p-5 shadow-2"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="grid gap-1">
            <h2 id="payroll-dialog-title" className="text-md">{title}</h2>
            {hint ? (
              <p id="payroll-dialog-hint" className="text-text-muted text-sm">{hint}</p>
            ) : null}
          </div>
          <button
            type="button"
            aria-label={t('payment.close')}
            onClick={onClose}
            className="text-text-muted hover:text-text focus-visible:ring-primary inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-input focus-visible:outline-none focus-visible:ring-2"
          >
            <X aria-hidden="true" size={16} strokeWidth={2} />
          </button>
        </div>

        {children}
        {footer}
      </div>
    </div>
  );
}
