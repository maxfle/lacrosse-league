import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getStandings, getStandingsSeasons } from './standings';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';

// Builds its own league so the tests do not depend on seeded data.
let fx: TeamFixture;
let upperId: string;
let jvId: string;
let leagueId: string;
const teams: Record<string, string> = {};

async function addTeam(name: string, conferenceId: string, season = 2000) {
  const program = await pool.query<{ id: string }>(
    'INSERT INTO programs (league_id, school_name) VALUES ($1, $2) RETURNING id',
    [leagueId, name]
  );
  const team = await pool.query<{ id: string }>(
    'INSERT INTO teams (program_id, conference_id, season_year) VALUES ($1, $2, $3) RETURNING id',
    [program.rows[0].id, conferenceId, season]
  );
  return team.rows[0].id;
}

async function addGame(home: string, away: string, homeScore: number, awayScore: number, isConference: boolean) {
  const game = await pool.query<{ id: string }>(
    `INSERT INTO games (home_team_id, away_team_id, game_date, status, is_conference)
     VALUES ($1, $2, '2000-04-01', 'completed', $3) RETURNING id`,
    [teams[home], teams[away], isConference]
  );
  await pool.query(
    'INSERT INTO game_periods (game_id, period_number, home_score, away_score) VALUES ($1, 1, $2, $3)',
    [game.rows[0].id, homeScore, awayScore]
  );
}

beforeAll(async () => {
  fx = await createTeamFixture();
  const base = await pool.query<{ conference_id: string; league_id: string }>(
    'SELECT t.conference_id, c.league_id FROM teams t JOIN conferences c ON c.id = t.conference_id WHERE t.id = $1',
    [fx.teamId]
  );
  upperId = base.rows[0].conference_id;
  leagueId = base.rows[0].league_id;
  jvId = (await pool.query<{ id: string }>(
    `INSERT INTO conferences (league_id, name, level) VALUES ($1, 'Test JV', 'jv') RETURNING id`, [leagueId]
  )).rows[0].id;

  teams.A = await addTeam('Alpha', upperId);
  teams.B = await addTeam('Bravo', upperId);
  teams.C = await addTeam('Charlie', upperId);
  teams.J = await addTeam('Junior', jvId);
  teams.X = await addTeam('Outsider', jvId);

  // Conference games: A beats B and C, B beats C.
  await addGame('A', 'B', 10, 5, true);
  await addGame('C', 'A', 4, 9, true);
  await addGame('B', 'C', 8, 7, true);
  // Charlie also beats a JV team out of conference: it counts overall, not in the conference record.
  await addGame('C', 'J', 12, 3, false);
});

afterAll(async () => {
  await fx.cleanup();
  await pool.end();
});

describe('getStandings', () => {
  it('counts conference games only, and sorts by conference win percentage', async () => {
    const rows = (await getStandings(upperId, 2000)).filter((r) => ['Alpha', 'Bravo', 'Charlie'].includes(r.school_name));
    expect(rows.map((r) => [r.school_name, Number(r.conf_wins), Number(r.conf_losses)])).toEqual([
      ['Alpha', 2, 0],
      ['Bravo', 1, 1],
      ['Charlie', 0, 2],
    ]);
  });

  it('keeps the overall record separate, including non-conference games', async () => {
    const charlie = (await getStandings(upperId, 2000)).find((r) => r.school_name === 'Charlie')!;
    expect(Number(charlie.overall_wins)).toBe(1);
    expect(Number(charlie.overall_losses)).toBe(2);
  });

  it('keeps JV teams out of the varsity conference', async () => {
    const upper = (await getStandings(upperId, 2000)).map((r) => r.school_name);
    const jv = (await getStandings(jvId, 2000)).map((r) => r.school_name);
    expect(upper).not.toContain('Junior');
    expect(jv.sort()).toEqual(['Junior', 'Outsider']);
  });

  it('shows a team with no games with a 0-0 record', async () => {
    const outsider = (await getStandings(jvId, 2000)).find((r) => r.school_name === 'Outsider')!;
    expect(Number(outsider.conf_wins) + Number(outsider.conf_losses)).toBe(0);
  });
});

describe('getStandingsSeasons', () => {
  it('lists only seasons with completed games, newest first', async () => {
    const empty = await addTeam('Future', upperId, 2099);
    expect(empty).toBeTruthy();
    const seasons = await getStandingsSeasons();
    expect(seasons).toContain(2000);
    expect(seasons).not.toContain(2099);
    expect(seasons).toEqual([...seasons].sort((a, b) => b - a));
  });
});
