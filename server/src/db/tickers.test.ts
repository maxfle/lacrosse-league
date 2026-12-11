import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { getTickerGames } from './tickers';

let fx: TeamFixture;
const now = new Date('2027-04-15T18:00:00Z');

async function addGame(daysFromNow: number, status: 'completed' | 'scheduled') {
  const date = new Date(now.getTime() + daysFromNow * 86_400_000).toISOString();
  const { rows } = await pool.query<{ id: string }>(
    `INSERT INTO games (home_team_id, away_team_id, game_date, status) VALUES ($1, $1, $2, $3) RETURNING id`,
    [fx.teamId, date, status]
  );
  return rows[0].id;
}
const ids = (games: { id: string }[]) => games.map((g) => g.id);

beforeAll(async () => {
  fx = await createTeamFixture();
  await pool.query(`UPDATE conferences SET name = 'Upper Conference' WHERE id = (SELECT conference_id FROM teams WHERE id = $1)`, [fx.teamId]);
});

afterAll(async () => {
  await fx.cleanup();
  await pool.end();
});

describe('getTickerGames', () => {
  it('recent results cover the last 7 days of completed games only', async () => {
    const inside = await addGame(-6, 'completed');
    const tooOld = await addGame(-9, 'completed');
    const notPlayed = await addGame(-2, 'scheduled');
    const found = ids(await getTickerGames('recent', 'upper', now));
    expect(found).toContain(inside);
    expect(found).not.toContain(tooOld);
    expect(found).not.toContain(notPlayed);
  });

  it('upcoming games cover the next 7 days of scheduled games only', async () => {
    const inside = await addGame(5, 'scheduled');
    const tooFar = await addGame(12, 'scheduled');
    const found = ids(await getTickerGames('upcoming', 'upper', now));
    expect(found).toContain(inside);
    expect(found).not.toContain(tooFar);
  });

  it('filters by Upper, Lower and JV', async () => {
    const game = await addGame(-1, 'completed');
    expect(ids(await getTickerGames('recent', 'upper', now))).toContain(game);
    expect(ids(await getTickerGames('recent', 'lower', now))).not.toContain(game);
    expect(ids(await getTickerGames('recent', 'jv', now))).not.toContain(game);

    await pool.query(`UPDATE conferences SET name = 'Lower Conference' WHERE id = (SELECT conference_id FROM teams WHERE id = $1)`, [fx.teamId]);
    expect(ids(await getTickerGames('recent', 'lower', now))).toContain(game);

    await pool.query(`UPDATE conferences SET level = 'jv' WHERE id = (SELECT conference_id FROM teams WHERE id = $1)`, [fx.teamId]);
    expect(ids(await getTickerGames('recent', 'jv', now))).toContain(game);
  });
});
