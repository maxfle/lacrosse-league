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

const open = (periods = [{ period_number: 1, home_score: 7, away_score: 3 }, { period_number: 2, home_score: 5, away_score: 4 }]) => {
  vi.mocked(api.get).mockResolvedValue({
    data: {
      game, periods,
      playerStats: [], scoringEvents: [], headToHead: [],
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

  it('does not invent quarters when only the final score is known', async () => {
    open([{ period_number: 1, home_score: 12, away_score: 7 }]);
    expect(await screen.findByTestId('final-score')).toBeTruthy();
    expect(screen.queryByText('Q1')).toBeNull();
  });
});
