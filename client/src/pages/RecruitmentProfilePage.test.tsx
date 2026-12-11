import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import RecruitmentProfilePage from './RecruitmentProfilePage';
import api from '../api/axios';

vi.mock('../api/axios', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

const blank = {
  first_name: 'Alex', last_name: 'Sample', is_public: false, commitment_status: 'uncommitted',
  isOwner: true, canManage: false, exists: false, highlightLinks: [],
};

const open = (profile: object) => {
  vi.mocked(api.get).mockResolvedValue({ data: profile });
  vi.mocked(api.post).mockResolvedValue({ data: {} });
  render(
    <MemoryRouter initialEntries={['/recruitment/p1']}>
      <Routes><Route path="/recruitment/:playerId" element={<RecruitmentProfilePage />} /></Routes>
    </MemoryRouter>
  );
};

describe('RecruitmentProfilePage', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('lets a player with no profile fill one in', async () => {
    open(blank);

    fireEvent.change(await screen.findByLabelText('GPA'), { target: { value: '3.5' } });
    fireEvent.click(screen.getByRole('button', { name: /save profile/i }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/recruitment', expect.objectContaining({ playerId: 'p1', gpa: '3.5' }))
    );
  });

  it('makes the coach wait for the player to ask before offering Make Public', async () => {
    open({ ...blank, isOwner: false, canManage: true, exists: true, is_public: false, public_requested: false });
    const button = await screen.findByRole('button', { name: /make public/i });
    expect((button as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/waiting for .* to ask/i)).toBeTruthy();
  });

  it('lets the coach approve once the player has asked', async () => {
    open({ ...blank, isOwner: false, canManage: true, exists: true, is_public: false, public_requested: true });
    const button = await screen.findByRole('button', { name: /make public/i });
    expect((button as HTMLButtonElement).disabled).toBe(false);
  });

  it('tells the player their request is waiting for the coach', async () => {
    open({ ...blank, exists: true, is_public: false, public_requested: true });
    expect(await screen.findByText(/waiting for your coach/i)).toBeTruthy();
  });

  it("offers no editing on someone else's profile", async () => {
    open({ ...blank, isOwner: false, exists: true, is_public: true });

    await screen.findByText('Alex Sample');

    expect(screen.queryByRole('button', { name: /edit profile|make public|request public/i })).toBeNull();
  });
});
