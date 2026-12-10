import { pool } from './pool';
import type { AuthUser } from '../middleware/auth';

export type Actor = Pick<AuthUser, 'id' | 'role'>;

export const isAdmin = (actor: Actor) => actor.role === 'admin' || actor.role === 'super_admin';

/** Admins manage every player; coaches only those in a program they coach. */
export async function canManagePlayer(actor: Actor, playerId: string): Promise<boolean> {
  if (isAdmin(actor)) return true;
  if (actor.role !== 'coach') return false;
  const result = await pool.query(
    `SELECT 1 FROM players pl
     JOIN program_coaches pc ON pc.program_id = pl.program_id
     WHERE pl.id = $1 AND pc.user_id = $2`,
    [playerId, actor.id]
  );
  return result.rows.length > 0;
}

export async function canManageTeam(actor: Actor, teamId: string): Promise<boolean> {
  if (isAdmin(actor)) return true;
  if (actor.role !== 'coach') return false;
  const result = await pool.query(
    `SELECT 1 FROM teams t
     JOIN program_coaches pc ON pc.program_id = t.program_id
     WHERE t.id = $1 AND pc.user_id = $2`,
    [teamId, actor.id]
  );
  return result.rows.length > 0;
}

export interface TeamSummary {
  id: string;
  school_name: string;
  season_year: number;
  conference_id: string;
  conference_name: string;
}

const TEAM_SUMMARY = `
  SELECT t.id, p.school_name, t.season_year, c.id AS conference_id, c.name AS conference_name
  FROM teams t
  JOIN programs p ON p.id = t.program_id
  JOIN conferences c ON c.id = t.conference_id
  JOIN leagues l ON l.id = c.league_id`;

export async function getAllTeams(): Promise<TeamSummary[]> {
  const result = await pool.query<TeamSummary>(
    `${TEAM_SUMMARY} WHERE l.is_active ORDER BY t.season_year DESC, p.school_name`
  );
  return result.rows;
}

export async function getManageableTeams(actor: Actor): Promise<TeamSummary[]> {
  if (isAdmin(actor)) return getAllTeams();
  const result = await pool.query<TeamSummary>(
    `${TEAM_SUMMARY}
     JOIN program_coaches pc ON pc.program_id = t.program_id
     WHERE pc.user_id = $1 AND $2 = 'coach'
     ORDER BY t.season_year DESC, p.school_name`,
    [actor.id, actor.role]
  );
  return result.rows;
}

export interface StatEntry { player_id: string; team_id: string; }
export interface ScoringEntry { scorer_id: string; assist_id?: string | null; team_id: string; }

/** The teams in this game that the actor may enter stats for. */
export async function getEditableGameTeams(actor: Actor, gameId: string): Promise<string[]> {
  const game = (await pool.query<{ home_team_id: string; away_team_id: string }>(
    'SELECT home_team_id, away_team_id FROM games WHERE id = $1',
    [gameId]
  )).rows[0];
  if (!game) return [];
  const teams: string[] = [];
  for (const teamId of [game.home_team_id, game.away_team_id]) {
    if (await canManageTeam(actor, teamId)) teams.push(teamId);
  }
  return teams;
}

/** Returns why this submission is not allowed, or null if it is. */
export async function findStatsViolation(
  actor: Actor,
  gameId: string,
  playerStats: StatEntry[] = [],
  scoringEvents: ScoringEntry[] = []
): Promise<string | null> {
  const teams = await getEditableGameTeams(actor, gameId);
  if (teams.length === 0) return 'Not authorized for this game';
  if (isAdmin(actor)) return null;

  const claims = [
    ...playerStats.map((s) => ({ teamId: s.team_id, playerId: s.player_id })),
    ...scoringEvents.flatMap((e) =>
      [e.scorer_id, e.assist_id].filter(Boolean).map((playerId) => ({ teamId: e.team_id, playerId }))
    ),
  ];
  if (claims.length === 0) return null;

  const roster = await pool.query<{ team_id: string; player_id: string }>(
    'SELECT team_id, player_id FROM roster_entries WHERE team_id = ANY($1)',
    [teams]
  );
  const allowed = new Set(roster.rows.map((r) => `${r.team_id}:${r.player_id}`));
  return claims.every((c) => allowed.has(`${c.teamId}:${c.playerId}`))
    ? null
    : 'You can only enter stats for players on your own roster';
}
