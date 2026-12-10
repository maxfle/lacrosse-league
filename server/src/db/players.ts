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
  email: string | null;
}

export async function getTeamRoster(teamId: string): Promise<RosterRow[]> {
  const result = await pool.query<RosterRow>(
    `SELECT pl.*, re.season_year,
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

export async function getPlayersForUser(_userId: string): Promise<{ id: string; email_public: boolean }[]> {
  return [];
}

export async function setEmailVisibility(_userId: string, _playerId: string, _isPublic: boolean): Promise<boolean> {
  return false;
}

export async function linkPlayerRecords(_userId: string): Promise<void> {}
