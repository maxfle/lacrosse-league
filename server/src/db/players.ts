import { pool } from './pool';
import { Actor, canManagePlayer } from './permissions';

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
      CASE WHEN pl.email_public AND pl.email_coach_approved THEN pl.invite_email END AS email,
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

export async function setEmailApproval(playerId: string, approved: boolean): Promise<boolean> {
  const result = await pool.query(
    'UPDATE players SET email_coach_approved = $1, updated_at = NOW() WHERE id = $2 RETURNING id',
    [approved, playerId]
  );
  return result.rows.length > 0;
}

export interface EmailSharing {
  isOwner: boolean;
  canApprove: boolean;
  requested: boolean;
  approved: boolean;
  email: string;
}

/** Null for anyone who is neither the player nor allowed to approve. */
export async function getEmailSharing(actor: Actor, playerId: string): Promise<EmailSharing | null> {
  const result = await pool.query<{ user_id: string | null; invite_email: string; email_public: boolean; email_coach_approved: boolean }>(
    'SELECT user_id, invite_email, email_public, email_coach_approved FROM players WHERE id = $1',
    [playerId]
  );
  const player = result.rows[0];
  if (!player) return null;
  const isOwner = player.user_id === actor.id;
  const canApprove = await canManagePlayer(actor, playerId);
  if (!isOwner && !canApprove) return null;
  return {
    isOwner,
    canApprove,
    requested: player.email_public,
    approved: player.email_coach_approved,
    email: player.invite_email,
  };
}

export interface PlayerDetail {
  id: string;
  first_name: string;
  last_name: string;
  jersey_number: string;
  position: string;
  grad_year: number;
  program_id: string;
  school_name: string;
  team_id: string | null;
  email: string | null;
  has_public_recruitment_profile: boolean;
}

/** Public player header. Contact details are only included when the player and a coach both allowed it. */
export async function getPlayer(playerId: string): Promise<PlayerDetail | null> {
  const result = await pool.query<PlayerDetail>(
    `SELECT pl.id, pl.first_name, pl.last_name, pl.jersey_number, pl.position, pl.grad_year,
       pl.program_id, p.school_name,
       (SELECT re.team_id FROM roster_entries re WHERE re.player_id = pl.id
         ORDER BY re.season_year DESC LIMIT 1) AS team_id,
       CASE WHEN pl.email_public AND pl.email_coach_approved THEN pl.invite_email END AS email,
       EXISTS (SELECT 1 FROM recruitment_profiles rp WHERE rp.player_id = pl.id AND rp.is_public) AS has_public_recruitment_profile
     FROM players pl
     JOIN programs p ON p.id = pl.program_id
     WHERE pl.id = $1 AND pl.is_active = true`,
    [playerId]
  );
  return result.rows[0] ?? null;
}
