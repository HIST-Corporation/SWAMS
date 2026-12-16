// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { initI18n } from '@swams/i18n';
import { ProfilePersonal } from './ProfileSections.jsx';

initI18n({ lng: 'en' });

const mocks = vi.hoisted(() => ({ update: vi.fn() }));

vi.mock('../hooks/usePeople.js', () => ({
  useUpdatePerson: () => ({ mutate: mocks.update, isPending: false }),
}));

const t = (key, options = {}) =>
  ({
    'profile.personal.title': 'Personal information',
    'profile.personal.edit': 'Edit personal details',
    'profile.personal.save': 'Save personal details',
    'profile.personal.saved': 'Personal details updated.',
    'profile.phone': 'Phone',
    'profile.address': 'Address',
    'profile.personal.dob': 'Date of birth',
    'profile.personal.citizenship': 'Citizenship number',
    'profile.personal.pan': 'PAN number',
    'profile.personal.emergencyName': 'Emergency contact',
    'profile.personal.emergencyPhone': 'Emergency phone',
    'actions.cancel': 'Cancel',
    ...options,
  })[key] ?? key;

const person = {
  id: 'u_priya',
  phone: '+977 98-4100-1006',
  address: 'Koteshwor, Kathmandu',
  personal: {
    dateOfBirth: null,
    citizenshipNo: '***-***-1005',
    panNo: '60100005',
    emergencyName: 'Sample contact',
    emergencyPhone: '+977 98-0000-0000',
  },
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('ProfilePersonal', () => {
  it('lets HR edit the Personal tab fields and saves them on the employee', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    mocks.update.mockImplementation((payload, options) => options.onSuccess({ person }));
    render(
      <ProfilePersonal
        person={person}
        access={{ canSeePersonal: true, canEdit: true }}
        t={t}
        onSaved={onSaved}
      />,
    );

    await user.click(screen.getByRole('button', { name: /edit personal details/i }));
    expect(screen.getByLabelText(/^phone/i)).toHaveValue('+977 98-4100-1006');
    expect(screen.getByLabelText(/^address/i)).toHaveValue('Koteshwor, Kathmandu');

    fireEvent.change(screen.getByLabelText(/^phone/i), { target: { value: '+977 98-1111-2222' } });
    fireEvent.change(screen.getByLabelText(/^address/i), { target: { value: 'Baneshwor, Kathmandu' } });
    fireEvent.change(screen.getByLabelText(/date of birth/i), { target: { value: '1995-04-12' } });
    fireEvent.change(screen.getByLabelText(/citizenship number/i), {
      target: { value: '27-01-70-12345' },
    });
    fireEvent.change(screen.getByLabelText(/pan number/i), { target: { value: '601234567' } });
    fireEvent.change(screen.getByLabelText(/emergency contact/i), { target: { value: 'Asha Rai' } });
    fireEvent.change(screen.getByLabelText(/emergency phone/i), {
      target: { value: '+977 98-3333-4444' },
    });
    await user.click(screen.getByRole('button', { name: /save personal details/i }));

    expect(mocks.update).toHaveBeenCalledWith(
      {
        id: 'u_priya',
        phone: '+977 98-1111-2222',
        address: 'Baneshwor, Kathmandu',
        personal: {
          dateOfBirth: '1995-04-12',
          citizenshipNo: '27-01-70-12345',
          panNo: '601234567',
          emergencyName: 'Asha Rai',
          emergencyPhone: '+977 98-3333-4444',
        },
      },
      expect.objectContaining({ onSuccess: expect.any(Function), onError: expect.any(Function) }),
    );
    expect(onSaved).toHaveBeenCalledWith('Personal details updated.');
    expect(screen.queryByRole('button', { name: /save personal details/i })).not.toBeInTheDocument();
  });

  it('shows the server error and keeps the form open', async () => {
    const user = userEvent.setup();
    mocks.update.mockImplementation((payload, options) =>
      options.onError(new Error('Choose a valid date of birth.')),
    );
    render(
      <ProfilePersonal
        person={person}
        access={{ canSeePersonal: true, canEdit: true }}
        t={t}
      />,
    );

    await user.click(screen.getByRole('button', { name: /edit personal details/i }));
    fireEvent.change(screen.getByLabelText(/date of birth/i), { target: { value: '1995-02-30' } });
    await user.click(screen.getByRole('button', { name: /save personal details/i }));

    expect(screen.getByRole('alert')).toHaveTextContent('Choose a valid date of birth.');
    expect(screen.getByRole('button', { name: /save personal details/i })).toBeInTheDocument();
  });

  it('does not show the edit control without users.manage', () => {
    render(
      <ProfilePersonal
        person={person}
        access={{ canSeePersonal: true, canEdit: false }}
        t={t}
      />,
    );
    expect(screen.queryByRole('button', { name: /edit personal details/i })).not.toBeInTheDocument();
    expect(screen.getByText('Koteshwor, Kathmandu')).toBeInTheDocument();
  });
});
