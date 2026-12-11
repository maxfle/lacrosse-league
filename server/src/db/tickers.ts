import { pool } from './pool';

export type TickerKind = 'recent' | 'upcoming';
export type TickerGroup = 'upper' | 'lower' | 'jv';

export const TICKER_GROUPS: readonly TickerGroup[] = ['upper', 'lower', 'jv'];
const WINDOW_DAYS = 7;

export interface TickerGame {
  id: string;
  game_date: Date;
  status: string;
  home_team_name: string;
  home_team_id: string;
  away_team_name: string;
  away_team_id: string;
  home_total: number;
  away_total: number;
  field_name: string | null;
}

/**
 * Games for the home page tickers: the last 7 days of results or the next 7 days of scheduled games,
 * for the Upper or Lower conference or JV. A game counts when either team is in that group.
 */
export async function getTickerGames(kind: TickerKind, group: TickerGroup, now: Date = new Date()): Promise<TickerGame[]> {
  const recent = kind === 'recent';
  const result = await pool.query<TickerGame>(
    `SELECT g.id, g.game_date, g.status, g.field_name,
        hp.school_name AS home_team_name, g.home_team_id,
        ap.school_name AS away_team_name, g.away_team_id,
        (SELECT COALESCE(SUM(gp.home_score), 0) FROM game_periods gp WHERE gp.game_id = g.id)::int AS home_total,
        (SELECT COALESCE(SUM(gp.away_score), 0) FROM game_periods gp WHERE gp.game_id = g.id)::int AS away_total
     FROM games g
     JOIN teams ht ON ht.id = g.home_team_id
     JOIN conferences hc ON hc.id = ht.conference_id
     JOIN programs hp ON hp.id = ht.program_id
     JOIN teams at ON at.id = g.away_team_id
     JOIN conferences ac ON ac.id = at.conference_id
     JOIN programs ap ON ap.id = at.program_id
     WHERE g.status = $1
       AND g.game_date BETWEEN $2::timestamptz AND $3::timestamptz
       AND CASE WHEN $4 = 'jv' THEN (hc.level = 'jv' OR ac.level = 'jv')
                ELSE ((hc.level = 'varsity' AND hc.name ILIKE $5) OR (ac.level = 'varsity' AND ac.name ILIKE $5)) END
     ORDER BY g.game_date ${recent ? 'DESC' : 'ASC'} LIMIT 20`,
    [
      recent ? 'completed' : 'scheduled',
      new Date(now.getTime() - (recent ? WINDOW_DAYS : 0) * 86_400_000),
      new Date(now.getTime() + (recent ? 0 : WINDOW_DAYS) * 86_400_000),
      group,
      `${group}%`,
    ]
  );
  return result.rows;
}
