import { pool } from './pool';

export interface PlayerStatLine {
  game_date: Date;
  is_in_state: boolean;
  opponent: string;
  goals: number;
}

export async function getPlayerStats(playerId: string, season?: number): Promise<PlayerStatLine[]> {
  let query = `
    SELECT
      pgs.*,
      g.game_date, g.is_in_state,
      CASE WHEN g.home_team_id = pgs.team_id THEN ap.school_name ELSE hp.school_name END AS opponent
    FROM player_game_stats pgs
    JOIN games g ON g.id = pgs.game_id
    JOIN teams ht ON ht.id = g.home_team_id
    JOIN programs hp ON hp.id = ht.program_id
    JOIN teams at ON at.id = g.away_team_id
    JOIN programs ap ON ap.id = at.program_id
    WHERE pgs.player_id = $1 AND g.status = 'completed'
  `;
  const params: (string | number)[] = [playerId];

  if (season) {
    query += ` AND EXTRACT(YEAR FROM g.game_date) = $2`;
    params.push(season);
  }

  query += ' ORDER BY g.game_date DESC';
  const result = await pool.query<PlayerStatLine>(query, params);
  return result.rows;
}

export interface RosterRow {
  id: string;
  first_name: string;
  last_name: string;
  jersey_number: string;
  position: string;
  grad_year: number;
  season_year: number;
  email: string | null;
  has_public_recruitment_profile: boolean | null;
}

// Public data: list columns explicitly so private ones are never exposed by default.
export async function getTeamRoster(teamId: string): Promise<RosterRow[]> {
  const result = await pool.query<RosterRow>(
    `SELECT pl.id, pl.first_name, pl.last_name, pl.jersey_number, pl.position, pl.grad_year,
      re.season_year,
      CASE WHEN pl.email_public THEN pl.invite_email END AS email,
      rp.is_public AS has_public_recruitment_profile
     FROM roster_entries re
     JOIN players pl ON pl.id = re.player_id
     LEFT JOIN recruitment_profiles rp ON rp.player_id = pl.id
     WHERE re.team_id = $1
     ORDER BY pl.jersey_number::int`,
    [teamId]
  );
  return result.rows;
}

export async function getPlayersForUser(userId: string): Promise<{ id: string; email_public: boolean }[]> {
  const result = await pool.query<{ id: string; email_public: boolean }>(
    'SELECT id, email_public FROM players WHERE user_id = $1 AND is_active = true',
    [userId]
  );
  return result.rows;
}

/** Returns false if the player record does not belong to this user. */
export async function setEmailVisibility(userId: string, playerId: string, isPublic: boolean): Promise<boolean> {
  const result = await pool.query(
    'UPDATE players SET email_public = $1, updated_at = NOW() WHERE id = $2 AND user_id = $3 RETURNING id',
    [isPublic, playerId, userId]
  );
  return result.rows.length > 0;
}

/** Claims unowned roster records matching a verified player's email. */
export async function linkPlayerRecords(userId: string): Promise<void> {
  await pool.query(
    `UPDATE players pl SET user_id = u.id, updated_at = NOW()
     FROM users u
     WHERE u.id = $1 AND u.role = 'player' AND u.is_verified
       AND pl.user_id IS NULL AND LOWER(pl.invite_email) = LOWER(u.email)`,
    [userId]
  );
}
