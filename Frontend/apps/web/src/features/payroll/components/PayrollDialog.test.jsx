// @vitest-environment jsdom
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { I18nextProvider } from 'react-i18next';
import { initI18n } from '@swams/i18n';
import { PayrollDialog } from './PayrollDialog.jsx';

const i18n = initI18n({ lng: 'en' });

/** A button that opens a dialog with one field — the shape both payroll dialogs use. */
function Scene() {
  const [open, setOpen] = useState(false);

  return (
    <I18nextProvider i18n={i18n}>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {open ? (
        <PayrollDialog
          title="Record payment"
          hint="How it was disbursed."
          onClose={() => setOpen(false)}
          footer={
            <button type="button" onClick={() => setOpen(false)}>
              Save
            </button>
          }
        >
          <label htmlFor="reference">Reference</label>
          <input id="reference" />
        </PayrollDialog>
      ) : null}
    </I18nextProvider>
  );
}

describe('PayrollDialog focus', () => {
  it('lands on the first field, keeps Tab inside, and returns focus to the opener', async () => {
    const user = userEvent.setup();
    render(<Scene />);

    const trigger = screen.getByRole('button', { name: 'Open' });
    await user.click(trigger);

    const field = screen.getByLabelText('Reference');
    expect(document.activeElement).toBe(field);

    // Tab runs over every stop in the panel and wraps back to the first one.
    const dialog = screen.getByRole('dialog');
    const stops = [...dialog.querySelectorAll('button, input')];
    expect(stops.length).toBeGreaterThan(1);
    for (let index = 0; index < stops.length; index += 1) {
      await user.tab();
      expect(dialog.contains(document.activeElement)).toBe(true);
    }

    // Shift+Tab from the first stop jumps to the last, never out of the panel.
    stops[0].focus();
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(stops[stops.length - 1]);

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });
});
