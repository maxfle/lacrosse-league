import { StrictMode } from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from './App';
import api from './api/axios';

vi.mock('./api/axios', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

// StrictMode matches main.tsx and runs effects twice, as in development.
const open = (url: string) =>
  render(
    <StrictMode>
      <MemoryRouter initialEntries={[url]}>
        <App />
      </MemoryRouter>
    </StrictMode>
  );

const type = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('links sent by email', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockImplementation(async (url) => ({ data: url.includes('recruiting-period') ? null : [] }));
    vi.mocked(api.post).mockResolvedValue({ data: {} });
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows a public recruitment profile to a visitor who is not logged in', async () => {
    vi.mocked(api.get).mockResolvedValue({
      data: {
        first_name: 'Alex', last_name: 'Sample', is_public: true, commitment_status: 'uncommitted',
        isOwner: false, canManage: false, exists: true, highlightLinks: [],
      },
    });
    open('/recruitment/p1');

    expect(await screen.findByText('Alex Sample')).toBeTruthy();
    expect(screen.queryByLabelText(/email/i)).toBeNull(); // not bounced to the login form
  });

  it('verifies the email token once', async () => {
    open('/verify-email?token=abc');

    expect(await screen.findByText(/your email is verified/i)).toBeTruthy();
    const calls = vi.mocked(api.get).mock.calls.filter(([url]) => url.startsWith('/auth/verify-email'));
    expect(calls).toEqual([['/auth/verify-email', { params: { token: 'abc' } }]]);
  });

  it('requests a password reset link', async () => {
    open('/forgot-password');

    type(/email/i, 'a@example.com');
    fireEvent.click(screen.getByRole('button', { name: /send reset link/i }));

    expect(await screen.findByText(/reset link has been sent/i)).toBeTruthy();
    expect(api.post).toHaveBeenCalledWith('/auth/forgot-password', { email: 'a@example.com' });
  });

  it('sets a new password with the emailed token', async () => {
    open('/reset-password?token=xyz');

    type(/new password/i, 'longenough1');
    fireEvent.click(screen.getByRole('button', { name: /set password/i }));

    expect(await screen.findByText(/password has been reset/i)).toBeTruthy();
    expect(api.post).toHaveBeenCalledWith('/auth/reset-password', { token: 'xyz', password: 'longenough1' });
  });
});
