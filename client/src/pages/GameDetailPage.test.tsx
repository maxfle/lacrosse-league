import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import GameDetailPage from './GameDetailPage';
import api from '../api/axios';

vi.mock('../api/axios', () => ({ default: { get: vi.fn() } }));

const game = {
  id: 'g1', game_date: '2026-04-10T19:00:00Z', field_name: null, status: 'completed', is_conference: true, is_in_state: true,
  home_team_id: 'h', away_team_id: 'a', home_team_name: 'Brophy Prep', away_team_name: 'Arcadia',
};

const open = (playerStats: object[] = [], periods = [{ period_number: 1, home_score: 7, away_score: 3 }, { period_number: 2, home_score: 5, away_score: 4 }]) => {
  vi.mocked(api.get).mockResolvedValue({
    data: {
      game, periods,
      playerStats, scoringEvents: [], headToHead: [],
    },
  });
  render(
    <MemoryRouter initialEntries={['/games/g1']}>
      <Routes><Route path="/games/:gameId" element={<GameDetailPage />} /></Routes>
    </MemoryRouter>
  );
};

describe('GameDetailPage', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows the final score as a headline', async () => {
    open();
    expect(await screen.findByText('Final')).toBeTruthy();
    expect(screen.getByTestId('final-score').textContent).toBe('Brophy Prep 12 – 7 Arcadia');
  });

  it('explains empty box scores instead of showing empty tables', async () => {
    open();
    expect((await screen.findAllByText(/no player stats recorded/i))).toHaveLength(2);
  });

  it('shows saves and goals allowed for a field player who played goalie, and a dash for those who did not', async () => {
    const base = {
      team_id: 'h', jersey_number: '9', position: 'attack', goals: 0, assists: 0, shots_on_cage: 0, shots_off_cage: 0,
      ground_balls: 0, caused_turnovers: 0, man_up_goals: 0, man_down_goals: 0, clears_attempted: 0, clears_successful: 0,
      faceoffs_won: 0, faceoffs_attempted: 0, draw_controls: 0,
    };
    open([
      { ...base, player_id: 'a', first_name: 'Sub', last_name: 'Goalie', saves: 6, goals_allowed: 3 },
      { ...base, player_id: 'b', first_name: 'Plain', last_name: 'Attacker', saves: 0, goals_allowed: 0 },
    ]);
    await screen.findByText('Sub Goalie');
    const cells = (name: RegExp) => Array.from(screen.getByRole('row', { name }).querySelectorAll('td')).map((c) => c.textContent);
    expect(cells(/Sub Goalie/).slice(-2)).toEqual(['6', '3']);
    expect(cells(/Plain Attacker/).slice(-2)).toEqual(['—', '—']);
  });

  it('does not invent quarters when only the final score is known', async () => {
    open([], [{ period_number: 1, home_score: 12, away_score: 7 }]);
    expect(await screen.findByTestId('final-score')).toBeTruthy();
    expect(screen.queryByText('Q1')).toBeNull();
  });

  it('shows goals, shots, shots on goal, assists, ground balls, faceoff wins, caused turnovers, saves and goals allowed in the box score', async () => {
    const line = {
      player_id: 'p1', team_id: 'h', first_name: 'Alex', last_name: 'Sample', jersey_number: '1', position: 'goalie',
      goals: 2, assists: 1, shots_on_cage: 3, shots_off_cage: 2, ground_balls: 4, caused_turnovers: 2, saves: 11, goals_allowed: 5,
      man_up_goals: 0, man_down_goals: 0, clears_attempted: 0, clears_successful: 0, faceoffs_won: 6, faceoffs_attempted: 9, draw_controls: 0,
    };
    open([line]);
    await screen.findByText('Alex Sample');
    const headers = screen.getAllByRole('columnheader').map((h) => h.textContent);
    // The first four headers belong to the period score table above the box score.
    expect(headers.slice(4, 15)).toEqual(['#', 'Player', 'G', 'Sh', 'SOG', 'A', 'GB', 'FOW', 'CT', 'Saves', 'GA']);
    const cells = Array.from(screen.getByRole('row', { name: /Alex Sample/ }).querySelectorAll('td')).map((c) => c.textContent);
    expect(cells).toEqual(['1', 'Alex Sample', '2', '5', '3', '1', '4', '6', '2', '11', '5']);
  });
});
