import { pool } from './pool';

export interface StandingsRow {
  team_id: string;
  school_name: string;
  conf_wins: number;
  conf_losses: number;
  overall_wins: number;
  overall_losses: number;
}

export async function getStandings(conferenceId: string, seasonYear: number): Promise<StandingsRow[]> {
  const result = await pool.query(
    `SELECT * FROM (
      SELECT
      t.id AS team_id,
      p.school_name,
      COUNT(DISTINCT CASE
        WHEN g.status = 'completed' AND g.is_conference = true
          AND (
            (g.home_team_id = t.id AND (SELECT SUM(gp.home_score) FROM game_periods gp WHERE gp.game_id = g.id) >
                                        (SELECT SUM(gp.away_score) FROM game_periods gp WHERE gp.game_id = g.id))
            OR
            (g.away_team_id = t.id AND (SELECT SUM(gp.away_score) FROM game_periods gp WHERE gp.game_id = g.id) >
                                        (SELECT SUM(gp.home_score) FROM game_periods gp WHERE gp.game_id = g.id))
          )
        THEN g.id END) AS conf_wins,
      COUNT(DISTINCT CASE
        WHEN g.status = 'completed' AND g.is_conference = true
          AND (
            (g.home_team_id = t.id AND (SELECT SUM(gp.home_score) FROM game_periods gp WHERE gp.game_id = g.id) <
                                        (SELECT SUM(gp.away_score) FROM game_periods gp WHERE gp.game_id = g.id))
            OR
            (g.away_team_id = t.id AND (SELECT SUM(gp.away_score) FROM game_periods gp WHERE gp.game_id = g.id) <
                                        (SELECT SUM(gp.home_score) FROM game_periods gp WHERE gp.game_id = g.id))
          )
        THEN g.id END) AS conf_losses,
      COUNT(DISTINCT CASE
        WHEN g.status = 'completed'
          AND (
            (g.home_team_id = t.id AND (SELECT SUM(gp.home_score) FROM game_periods gp WHERE gp.game_id = g.id) >
                                        (SELECT SUM(gp.away_score) FROM game_periods gp WHERE gp.game_id = g.id))
            OR
            (g.away_team_id = t.id AND (SELECT SUM(gp.away_score) FROM game_periods gp WHERE gp.game_id = g.id) >
                                        (SELECT SUM(gp.home_score) FROM game_periods gp WHERE gp.game_id = g.id))
          )
        THEN g.id END) AS overall_wins,
      COUNT(DISTINCT CASE
        WHEN g.status = 'completed'
          AND (
            (g.home_team_id = t.id AND (SELECT SUM(gp.home_score) FROM game_periods gp WHERE gp.game_id = g.id) <
                                        (SELECT SUM(gp.away_score) FROM game_periods gp WHERE gp.game_id = g.id))
            OR
            (g.away_team_id = t.id AND (SELECT SUM(gp.away_score) FROM game_periods gp WHERE gp.game_id = g.id) <
                                        (SELECT SUM(gp.home_score) FROM game_periods gp WHERE gp.game_id = g.id))
          )
        THEN g.id END) AS overall_losses,
      COUNT(DISTINCT CASE
        WHEN g.status = 'completed' AND g.is_conference = true THEN g.id END) AS conf_games
     FROM teams t
     JOIN programs p ON p.id = t.program_id
     LEFT JOIN games g ON (g.home_team_id = t.id OR g.away_team_id = t.id)
     WHERE t.conference_id = $1 AND t.season_year = $2
     GROUP BY t.id, p.school_name
    ) standings
    ORDER BY
      CASE WHEN standings.conf_games = 0 THEN 0
           ELSE standings.conf_wins::float / NULLIF(standings.conf_games, 0)
      END DESC`,
    [conferenceId, seasonYear]
  );

  return result.rows.map(({ conf_games, ...row }) => row);
}

export async function getStandingsSeasons(): Promise<number[]> {
  const result = await pool.query<{ season_year: number }>(
    `SELECT DISTINCT t.season_year
     FROM teams t
     JOIN games g ON (g.home_team_id = t.id OR g.away_team_id = t.id)
     WHERE g.status = 'completed'
     ORDER BY t.season_year DESC`
  );
  return result.rows.map((row) => row.season_year);
}
