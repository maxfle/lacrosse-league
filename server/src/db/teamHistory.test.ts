import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { getTeamHistory } from './teamHistory';

let fx: TeamFixture;
let otherTeamId: string;

beforeAll(async () => {
  fx = await createTeamFixture();
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO teams (program_id, conference_id, season_year)
     SELECT program_id, conference_id, 2001 FROM teams WHERE id = $1 RETURNING id`,
    [fx.teamId]
  );
  otherTeamId = rows[0].id;
  // A 2001 win: 5-3 at home
  const game = await pool.query<{ id: string }>(
    `INSERT INTO games (home_team_id, away_team_id, game_date, status, is_conference)
     VALUES ($1, $2, '2001-04-01', 'completed', true) RETURNING id`,
    [otherTeamId, fx.teamId]
  );
  await pool.query(`INSERT INTO game_periods (game_id, period_number, home_score, away_score) VALUES ($1, 1, 5, 3)`, [game.rows[0].id]);
});

afterAll(async () => {
  await fx.cleanup();
  await pool.end();
});

describe('getTeamHistory', () => {
  it('lists every season of the same school, newest first, with that season\'s record', async () => {
    const history = await getTeamHistory(fx.teamId);
    expect(history.map((h) => h.season_year)).toEqual([2001, 2000]);
    expect(history[0]).toMatchObject({ team_id: otherTeamId, overall_wins: 1, overall_losses: 0, conf_wins: 1, conf_losses: 0 });
    expect(history[1]).toMatchObject({ team_id: fx.teamId, overall_wins: 0, overall_losses: 1 });
  });

  it('returns an empty list for an unknown team', async () => {
    expect(await getTeamHistory('00000000-0000-0000-0000-000000000000')).toEqual([]);
  });
});
