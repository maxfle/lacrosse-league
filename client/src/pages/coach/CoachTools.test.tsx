import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CoachDashboard from './CoachDashboard';
import api from '../../api/axios';

vi.mock('../../api/axios', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
}));

const team = { id: 't1', school_name: 'Test School', season_year: 2026, conference_id: 'c1', conference_name: 'Upper' };
const player = {
  id: 'p1', first_name: 'Alex', last_name: 'Sample', jersey_number: '1', position: 'goalie',
  grad_year: 2027, email: 'alex@example.com', email_requested: false, email_approved: false,
};
const skater = { ...player, id: 'p2', first_name: 'Sam', jersey_number: '7', position: 'attack' };
const game = {
  id: 'g1', game_date: '2026-04-10T19:00:00Z', game_type: 'regular_season', status: 'completed',
  home_team_id: 't1', home_team_name: 'Test School', away_team_name: 'Rival',
};

beforeEach(() => {
  vi.mocked(api.get).mockImplementation(async (url) => {
    if (url === '/teams/mine') return { data: [team] };
    if (url === '/teams/t1/managed-roster') return { data: [player, skater] };
    if (url === '/teams/t1/schedule') return { data: [game] };
    if (url === '/games/g1/team-stats/t1') {
      return {
        data: {
          periods: [{ period_number: 1, home_score: 9, away_score: 4 }],
          players: [{ player_id: 'p1', goals: 3, shots_on_cage: 5, shots_off_cage: 2, saves: 9, goals_allowed: 4 }],
        },
      };
    }
    return { data: [] };
  });
  vi.mocked(api.patch).mockResolvedValue({ data: {} });
  vi.mocked(api.delete).mockResolvedValue({ data: {} });
  vi.mocked(api.post).mockResolvedValue({ data: {} });
  render(<MemoryRouter><CoachDashboard /></MemoryRouter>);
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('player tools', () => {
  it('edits a player and saves the change', async () => {
    fireEvent.click(await screen.findByRole('button', { name: /edit alex sample/i }));
    fireEvent.change(await screen.findByLabelText('First name'), { target: { value: 'Alexander' } });
    fireEvent.click(screen.getByRole('button', { name: /save player/i }));

    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/players/p1', expect.objectContaining({ first_name: 'Alexander', position: 'goalie' }))
    );
  });

  it('removes a player from the roster only after confirming', async () => {
    const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    const button = await screen.findByRole('button', { name: /remove alex sample/i });

    fireEvent.click(button);
    expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click(button);

    await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/teams/t1/roster/p1'));
    confirm.mockRestore();
  });
});

describe('correcting a finished game', () => {
  const openGrid = async () => {
    fireEvent.click(await screen.findByRole('tab', { name: /schedule/i }));
    fireEvent.click(await screen.findByRole('button', { name: /edit stats/i }));
  };

  it('opens the saved stats instead of a blank grid and saves them back', async () => {
    await openGrid();
    const goals = await screen.findByLabelText('Goals for Alex Sample');
    await waitFor(() => expect((goals as HTMLInputElement).value).toBe('3'));

    fireEvent.click(screen.getByRole('button', { name: /save game stats/i }));
    await waitFor(() => expect(api.post).toHaveBeenCalled());
    const body = vi.mocked(api.post).mock.calls[0][1] as { playerStats: Record<string, number | string>[]; periods: unknown[] };
    expect(body.playerStats[0]).toMatchObject({ player_id: 'p1', goals: 3, shots_on_cage: 5, shots_off_cage: 2, saves: 9, goals_allowed: 4 });
    expect((screen.getByLabelText('Shots for Alex Sample') as HTMLInputElement).value).toBe('7');
    expect(body.periods).toEqual([{ period_number: 1, home_score: 9, away_score: 4 }]);
  });

  it('records goals, shots, shots on goal, assists, ground balls, faceoff wins and caused turnovers for everyone', async () => {
    await openGrid();
    await screen.findByLabelText('Goals for Alex Sample');
    for (const player of ['Alex Sample', 'Sam Sample']) {
      for (const name of ['Goals', 'Shots', 'Shots on goal', 'Assists', 'Ground balls', 'Faceoff wins', 'Caused turnovers']) {
        expect((screen.getByLabelText(`${name} for ${player}`) as HTMLInputElement).disabled).toBe(false);
      }
    }
  });

  it('will not save more shots on goal than shots', async () => {
    await openGrid();
    fireEvent.change(await screen.findByLabelText('Shots on goal for Sam Sample'), { target: { value: '4' } });
    fireEvent.change(screen.getByLabelText('Shots for Sam Sample'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: /save game stats/i }));
    expect(await screen.findByText(/shots on goal.*more than shots/i)).toBeTruthy();
    expect(api.post).not.toHaveBeenCalled();
  });

  it('only lets goalies have saves and goals allowed', async () => {
    await openGrid();
    expect((await screen.findByLabelText('Saves for Alex Sample') as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByLabelText('Saves for Sam Sample') as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText('Goals allowed for Alex Sample') as HTMLInputElement).disabled).toBe(false);
    expect((screen.getByLabelText('Goals allowed for Sam Sample') as HTMLInputElement).disabled).toBe(true);
  });
});
