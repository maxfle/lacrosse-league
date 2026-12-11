import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import TeamPage from './TeamPage';
import api from '../api/axios';

vi.mock('../api/axios', () => ({ default: { get: vi.fn() } }));

const team = { id: 't1', school_name: 'Brophy Prep', conference_id: 'c1', conference_name: 'Upper Conference', conference_level: 'varsity', season_year: 2026 };
const standings = [
  { team_id: 't2', school_name: 'Arcadia', conf_wins: 5, conf_losses: 1 },
  { team_id: 't1', school_name: 'Brophy Prep', conf_wins: 4, conf_losses: 2 },
];
const history = [
  { team_id: 't1', season_year: 2026, conference_name: 'Upper Conference', conf_wins: 4, conf_losses: 2, overall_wins: 9, overall_losses: 3 },
  { team_id: 't0', season_year: 2025, conference_name: 'Upper Conference', conf_wins: 3, conf_losses: 3, overall_wins: 7, overall_losses: 6 },
];

const open = (stats: object[] = []) => {
  vi.mocked(api.get).mockImplementation(async (url) => {
    const routes: Record<string, unknown> = {
      '/teams/t1': team, '/teams/t1/schedule': [], '/teams/t1/roster': [], '/teams/t1/stats': stats,
      '/teams/t1/history': history, '/standings?conferenceId=c1&season=2026': standings,
    };
    if (!(url in routes)) throw new Error(`unexpected ${url}`);
    return { data: routes[url] };
  });
  render(
    <MemoryRouter initialEntries={['/teams/t1']}>
      <Routes><Route path="/teams/:teamId" element={<TeamPage />} /></Routes>
    </MemoryRouter>
  );
};

describe('TeamPage', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('links to LaxNumbers for the team\'s season, opening in a new tab', async () => {
    open();
    const link = await screen.findByRole('link', { name: /laxnumbers.*2026/i });
    expect(link.getAttribute('href')).toBe('https://laxnumbers.com/ratings.php?y=2026&v=3013');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
  });

  it('says so when there are no stat leaders yet', async () => {
    open();
    expect(await screen.findByText(/no stats recorded yet/i)).toBeTruthy();
  });

  it('shows the conference standings in the sidebar and marks this team', async () => {
    open();
    const row = await screen.findByTestId('standings-t1');
    expect(row.textContent).toContain('Brophy Prep');
    expect(row.textContent).toContain('4-2');
    expect(row.getAttribute('aria-current')).toBe('true');
    expect(screen.getByTestId('standings-t2').getAttribute('aria-current')).toBeNull();
  });

  it('lists past seasons on the History tab with a link to each', async () => {
    open();
    fireEvent.click(await screen.findByRole('tab', { name: /history/i }));
    const link = await screen.findByRole('link', { name: /2025/ });
    expect(link.getAttribute('href')).toBe('/teams/t0');
    expect(screen.getByText(/7-6/)).toBeTruthy();
  });
});
