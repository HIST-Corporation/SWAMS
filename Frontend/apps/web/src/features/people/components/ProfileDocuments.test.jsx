// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initI18n } from '@swams/i18n';
import { ProfileDocuments } from './ProfileDocuments.jsx';

initI18n({ lng: 'en' });

const mocks = vi.hoisted(() => ({
  add: vi.fn(),
  update: vi.fn(),
  attach: vi.fn(),
  remove: vi.fn(),
}));

vi.mock('../hooks/usePeople.js', () => ({
  useAddPersonDocument: () => ({ mutateAsync: mocks.add, isPending: false }),
  useUpdatePersonDocument: () => ({ mutateAsync: mocks.update, isPending: false }),
  useAttachPersonDocumentFile: () => ({ mutateAsync: mocks.attach, isPending: false }),
  useDeletePersonDocument: () => ({ mutate: mocks.remove, isPending: false }),
}));

const access = { canEdit: true, canSeeDocuments: true };
const person = {
  id: 'u_priya',
  documents: [
    {
      id: 'doc_1',
      name: 'Old contract',
      category: 'contract',
      uploadedAt: '2026-01-01',
      expiresAt: null,
      fileName: 'old.pdf',
    },
  ],
};
const newFile = new File(['%PDF new'], 'new.pdf', { type: 'application/pdf' });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.update.mockResolvedValue({ document: {} });
  mocks.attach.mockResolvedValue({ document: {} });
});

describe('ProfileDocuments', () => {
  it('edits a document, shows its current file and replaces the file', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    render(<ProfileDocuments person={person} access={access} onSaved={onSaved} />);

    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.getByLabelText(/document name/i)).toHaveValue('Old contract');
    expect(screen.getByText(/current file: old.pdf/i)).toBeInTheDocument();

    const input = screen.getByLabelText(/attach a file/i);
    await user.upload(input, newFile);
    expect(screen.getByText(/selected file: new.pdf/i)).toBeInTheDocument();
    expect(input.files[0]).toBe(newFile);

    // Reopening the same document clears the old selection from the input.
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.queryByText(/selected file/i)).not.toBeInTheDocument();
    expect(input.files).toHaveLength(0);

    await user.upload(input, newFile);
    await user.click(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Document updated.'));
    expect(mocks.update).toHaveBeenCalledWith({
      id: 'u_priya',
      documentId: 'doc_1',
      name: 'Old contract',
      category: 'contract',
      expiresAt: null,
    });
    expect(mocks.attach).toHaveBeenCalledWith({
      id: 'u_priya',
      documentId: 'doc_1',
      file: newFile,
    });
    expect(screen.queryByRole('form')).not.toBeInTheDocument();
  });

  it('keeps the new document and chosen file after an upload failure, then retries the same document', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const created = {
      id: 'doc_2',
      name: 'New certificate',
      category: 'contract',
      uploadedAt: '2026-12-16',
      expiresAt: null,
      fileName: null,
    };
    mocks.add.mockResolvedValue({ document: created });
    mocks.attach.mockRejectedValueOnce(new Error('Network down'));

    render(<ProfileDocuments person={person} access={access} onSaved={onSaved} />);
    await user.click(screen.getByRole('button', { name: 'Add document' }));
    await user.type(screen.getByLabelText(/document name/i), 'New certificate');
    await user.upload(screen.getByLabelText(/attach a file/i), newFile);
    await user.click(screen.getByRole('button', { name: 'Save document' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(/network down/i);
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeInTheDocument();
    expect(screen.getByText(/selected file: new.pdf/i)).toBeInTheDocument();
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(mocks.attach).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith('Document updated.'));
    expect(mocks.add).toHaveBeenCalledTimes(1);
    expect(mocks.update).toHaveBeenCalledWith({
      id: 'u_priya',
      documentId: 'doc_2',
      name: 'New certificate',
      category: 'contract',
      expiresAt: null,
    });
    expect(mocks.attach).toHaveBeenCalledTimes(2);
    expect(mocks.attach).toHaveBeenLastCalledWith({
      id: 'u_priya',
      documentId: 'doc_2',
      file: newFile,
    });
    expect(screen.queryByRole('button', { name: 'Save changes' })).not.toBeInTheDocument();
  });
});
