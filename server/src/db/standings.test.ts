import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { getStandings } from './standings';
import { pool } from './pool';

// Relies on the Arizona seed data (npm run db:seed:arizona).
const SEASON_YEAR = 2026;

describe('getStandings', () => {
  let conferenceId: string;

  beforeAll(async () => {
    const result = await pool.query(
      `SELECT c.id FROM conferences c
       JOIN leagues l ON l.id = c.league_id
       WHERE l.name = 'Arizona Lacrosse League' AND c.name = 'Upper Conference'`
    );
    conferenceId = result.rows[0].id;
  });

  afterAll(async () => {
    await pool.end();
  });

  it('returns one row per team, sorted by conference win percentage descending', async () => {
    const rows = await getStandings(conferenceId, SEASON_YEAR);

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
