import { pool } from './pool';
import { Actor, getEditableGameTeams } from './permissions';
import { UUID } from './admin';

export const COUNTING_STATS = [
  'goals', 'assists', 'shots_on_cage', 'shots_off_cage', 'ground_balls', 'caused_turnovers', 'saves', 'goals_allowed',
  'man_up_goals', 'man_down_goals', 'clears_attempted', 'clears_successful',
  'faceoffs_won', 'faceoffs_lost', 'faceoffs_attempted', 'unforced_turnovers',
] as const;

export type PlayerGameLine = { player_id: string } & Record<(typeof COUNTING_STATS)[number], number>;

export interface TeamGameStats {
  periods: { period_number: number; home_score: number; away_score: number }[];
  players: PlayerGameLine[];
}

/** What was already saved for one team in a game, so the coach can correct it instead of starting from zeros. */
export async function getGameStatsForTeam(actor: Actor, gameId: string, teamId: string): Promise<TeamGameStats | 'forbidden'> {
  if (!UUID.test(gameId) || !UUID.test(teamId)) return 'forbidden';
  if (!(await getEditableGameTeams(actor, gameId)).includes(teamId)) return 'forbidden';
  const periods = await pool.query<TeamGameStats['periods'][number]>(
    'SELECT period_number, home_score, away_score FROM game_periods WHERE game_id = $1 ORDER BY period_number',
    [gameId]
  );
  const players = await pool.query<PlayerGameLine>(
    `SELECT re.player_id,
       ${COUNTING_STATS.filter((s) => s !== 'unforced_turnovers').map((s) => `COALESCE(pgs.${s}, 0) AS ${s}`).join(', ')},
       COALESCE(pr.unforced_turnovers, 0) AS unforced_turnovers
     FROM roster_entries re
     LEFT JOIN player_game_stats pgs ON pgs.player_id = re.player_id AND pgs.game_id = $1
     LEFT JOIN player_game_stats_private pr ON pr.player_id = re.player_id AND pr.game_id = $1
     WHERE re.team_id = $2`,
    [gameId, teamId]
  );
  return { periods: periods.rows, players: players.rows };
}

/** Saves and goals allowed are goalie stats, so a submission giving them to anyone else is rejected. */
export async function findGoalieStatsProblem(
  playerStats: ({ player_id: string } & Partial<Record<(typeof COUNTING_STATS)[number], number>>)[] = []
): Promise<string | null> {
  const flagged = playerStats
    .filter((s) => ((s.saves ?? 0) > 0 || (s.goals_allowed ?? 0) > 0) && UUID.test(s.player_id))
    .map((s) => s.player_id);
  if (flagged.length === 0) return null;
  const notGoalies = await pool.query(
    `SELECT first_name, last_name FROM players WHERE id = ANY($1) AND position <> 'goalie'`,
    [flagged]
  );
  if (notGoalies.rows.length === 0) return null;
  const { first_name, last_name } = notGoalies.rows[0];
  return `Only goalies can have saves or goals allowed (${first_name} ${last_name} is not a goalie)`;
}
