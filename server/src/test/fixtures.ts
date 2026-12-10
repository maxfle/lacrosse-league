import { randomUUID } from 'crypto';
import { pool } from '../db/pool';

async function insertId(sql: string, params: unknown[]): Promise<string> {
  const result = await pool.query<{ id: string }>(sql, params);
  return result.rows[0].id;
}

/** A throwaway league with one team; cleanup() removes it and any users it created. */
export async function createTeamFixture() {
  const leagueId = await insertId(
    `INSERT INTO leagues (name, state, is_active) VALUES ($1, 'AZ', false) RETURNING id`,
    [`Test League ${randomUUID()}`]
  );
  const conferenceId = await insertId(
    `INSERT INTO conferences (league_id, name, level) VALUES ($1, 'Test', 'varsity') RETURNING id`,
    [leagueId]
  );
  const programId = await insertId(
    `INSERT INTO programs (league_id, school_name) VALUES ($1, 'Test School') RETURNING id`,
    [leagueId]
  );
  const teamId = await insertId(
    `INSERT INTO teams (program_id, conference_id, season_year) VALUES ($1, $2, 2000) RETURNING id`,
    [programId, conferenceId]
  );
  const userIds: string[] = [];

  return {
    programId,
    teamId,

    async addUser({ email = `${randomUUID()}@example.com`, role = 'player', verified = true } = {}) {
      const id = await insertId(
        `INSERT INTO users (email, first_name, last_name, role, is_verified)
         VALUES ($1, 'Test', 'User', $2, $3) RETURNING id`,
        [email, role, verified]
      );
      userIds.push(id);
      return { id, email };
    },

    async addCoach(userId: string) {
      await pool.query('INSERT INTO program_coaches (program_id, user_id) VALUES ($1, $2)', [programId, userId]);
    },

    async addPlayer({ email = `${randomUUID()}@example.com`, userId = null as string | null } = {}) {
      const id = await insertId(
        `INSERT INTO players (program_id, user_id, first_name, last_name, jersey_number, position, grad_year, invite_email)
         VALUES ($1, $2, 'Test', 'Player', '9', 'attack', 2001, $3) RETURNING id`,
        [programId, userId, email]
      );
      await pool.query(
        'INSERT INTO roster_entries (team_id, player_id, season_year) VALUES ($1, $2, 2000)',
        [teamId, id]
      );
      return { id, email };
    },

    async addCompletedGame() {
      return insertId(
        `INSERT INTO games (home_team_id, away_team_id, game_date, status)
         VALUES ($1, $1, '2000-04-01', 'completed') RETURNING id`,
        [teamId]
      );
    },

    async cleanup() {
      await pool.query('DELETE FROM leagues WHERE id = $1', [leagueId]);
      await pool.query('DELETE FROM users WHERE id = ANY($1)', [userIds]);
    },
  };
}

export type TeamFixture = Awaited<ReturnType<typeof createTeamFixture>>;
