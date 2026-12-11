import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import PlayerPage from './PlayerPage';
import api from '../api/axios';
import { useAuthStore } from '../store/authStore';

vi.mock('../api/axios', () => ({
  default: { get: vi.fn(), patch: vi.fn() },
}));

const player = {
  id: 'p1', first_name: 'Alex', last_name: 'Sample', jersey_number: '1', position: 'attack', grad_year: 2027,
  program_id: 'prog1', team_id: 'team1', school_name: 'Brophy Prep', email: null, has_public_recruitment_profile: false,
};

const open = (overrides: object = {}, sharing: object | null = null) => {
  vi.mocked(api.get).mockImplementation(async (url) => {
    if (url === '/players/p1') return { data: { ...player, ...overrides } };
    if (url === '/players/p1/stats') return { data: [] };
    if (sharing) return { data: sharing };
    throw new Error('not allowed');
  });
  render(
    <MemoryRouter initialEntries={['/players/p1']}>
      <Routes><Route path="/players/:playerId" element={<PlayerPage />} /></Routes>
    </MemoryRouter>
  );
};

describe('PlayerPage', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    useAuthStore.setState({ user: null });
  });

  it('links the school to the team page, not the program id', async () => {
    open();
    const chip = await screen.findByRole('link', { name: 'Brophy Prep' });
    expect(chip.getAttribute('href')).toBe('/teams/team1');
  });

  it('hides the recruitment profile button when there is no public profile and the viewer cannot manage it', async () => {
    open();
    await screen.findByText(/Alex Sample/);
    expect(screen.queryByRole('link', { name: /recruitment profile/i })).toBeNull();
  });

  it('shows the button when the profile is public', async () => {
    open({ has_public_recruitment_profile: true });
    expect(await screen.findByRole('link', { name: /recruitment profile/i })).toBeTruthy();
  });

  it('shows the button to the player so they can create their profile', async () => {
    useAuthStore.setState({ user: { id: 'u1', email: 'a@x.com', firstName: 'A', lastName: 'S', role: 'player' } });
    open({}, { isOwner: true, canApprove: false, requested: false, approved: false, email: 'a@x.com' });
    expect(await screen.findByRole('link', { name: /recruitment profile/i })).toBeTruthy();
  });
});
