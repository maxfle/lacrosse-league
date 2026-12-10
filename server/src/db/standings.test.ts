import { describe, it, expect, afterAll } from 'vitest';
import { getStandings } from './standings';
import { pool } from './pool';

// Fixture from the seeded Arizona data: one conference with completed
// conference games, so win/loss percentage is actually computed.
const CONFERENCE_ID = '5ce0bb98-7e9d-4731-aa62-3d9c11e533cf';
const SEASON_YEAR = 2026;

describe('getStandings', () => {
  afterAll(async () => {
    await pool.end();
  });

  it('returns one row per team, sorted by conference win percentage descending', async () => {
    const rows = await getStandings(CONFERENCE_ID, SEASON_YEAR);

    expect(rows.length).toBeGreaterThan(0);

    for (const row of rows) {
      expect(typeof row.team_id).toBe('string');
      expect(typeof row.school_name).toBe('string');
      expect(Number.isInteger(Number(row.conf_wins))).toBe(true);
      expect(Number.isInteger(Number(row.conf_losses))).toBe(true);
    }

    const pcts = rows.map((r) => {
      const wins = Number(r.conf_wins);
      const losses = Number(r.conf_losses);
      const games = wins + losses;
      return games === 0 ? 0 : wins / games;
    });
    const sorted = [...pcts].sort((a, b) => b - a);
    expect(pcts).toEqual(sorted);
  });
});
