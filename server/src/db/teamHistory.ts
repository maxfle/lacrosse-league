import { pool } from './pool';
import { getStandings } from './standings';

export interface SeasonSummary {
  team_id: string;
  season_year: number;
  conference_name: string;
  conf_wins: number;
  conf_losses: number;
  overall_wins: number;
  overall_losses: number;
}

/** Every season of the school behind this team, newest first, each with its record. */
export async function getTeamHistory(teamId: string): Promise<SeasonSummary[]> {
  const seasons = await pool.query<{ team_id: string; season_year: number; conference_id: string; conference_name: string }>(
    `SELECT t.id AS team_id, t.season_year, t.conference_id, c.name AS conference_name
     FROM teams t
     JOIN conferences c ON c.id = t.conference_id
     WHERE t.program_id = (SELECT program_id FROM teams WHERE id = $1)
     ORDER BY t.season_year DESC`,
    [teamId]
  );
  return Promise.all(
    seasons.rows.map(async (s) => {
      const row = (await getStandings(s.conference_id, s.season_year)).find((r) => r.team_id === s.team_id);
      return {
        team_id: s.team_id,
        season_year: s.season_year,
        conference_name: s.conference_name,
        conf_wins: Number(row?.conf_wins ?? 0),
        conf_losses: Number(row?.conf_losses ?? 0),
        overall_wins: Number(row?.overall_wins ?? 0),
        overall_losses: Number(row?.overall_losses ?? 0),
      };
    })
  );
}
