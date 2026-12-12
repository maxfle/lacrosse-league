import { Router, Request, Response } from 'express';
import { pool } from '../db/pool';
import { requireAuth, requireRole, requireApproved } from '../middleware/auth';
import { getTeamRoster } from '../db/players';
import { canManageTeam, getAllTeams, getManageableTeams } from '../db/permissions';
import { getManagedRoster } from '../db/roster';

import { AdminError, UUID } from '../db/admin';
import { getTeamHistory } from '../db/teamHistory';
import { removeFromRoster } from '../db/roster';
import { listMyTeamRequests, requestTeam } from '../db/teamRequests';

export const teamRouter = Router();

// GET /api/teams — every active team, for picking an opponent
teamRouter.get('/', async (_req: Request, res: Response) => {
  try {
    return res.json(await getAllTeams());
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/teams/mine — teams the logged-in coach or admin can manage (must precede /:teamId)
teamRouter.get('/mine', requireAuth, requireRole('coach', 'admin', 'super_admin'), requireApproved, async (req: Request, res: Response) => {
  try {
    return res.json(await getManageableTeams(req.user!));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/teams/:teamId/managed-roster — includes emails, for the team's coach
teamRouter.get('/:teamId/managed-roster', requireAuth, requireRole('coach', 'admin', 'super_admin'), requireApproved, async (req: Request, res: Response) => {
  try {
    if (!(await canManageTeam(req.user!, req.params.teamId))) {
      return res.status(403).json({ error: 'Not authorized for this team' });
    }
    return res.json(await getManagedRoster(req.params.teamId));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/teams/:teamId — team hub data
// POST /api/teams/requests — a coach asks for a team; an admin must approve it
teamRouter.post('/requests', requireAuth, requireRole('coach'), requireApproved, async (req: Request, res: Response) => {
  const { schoolName, city, conferenceId, seasonYear } = req.body;
  if (typeof schoolName !== 'string' || typeof conferenceId !== 'string') {
    return res.status(400).json({ error: 'schoolName and conferenceId required' });
  }
  try {
    return res.status(201).json(await requestTeam(req.user!.id, { schoolName, city, conferenceId, seasonYear: Number(seasonYear) }));
  } catch (err) {
    if (err instanceof AdminError) return res.status(400).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/teams/requests/mine
teamRouter.get('/requests/mine', requireAuth, requireRole('coach'), async (req: Request, res: Response) => {
  try {
    return res.json(await listMyTeamRequests(req.user!.id));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

teamRouter.get('/:teamId', async (req: Request, res: Response) => {
  const { teamId } = req.params;
  try {
    const result = await pool.query(
      `SELECT t.*, p.school_name, c.name AS conference_name, c.level AS conference_level
       FROM teams t
       JOIN programs p ON p.id = t.program_id
       JOIN conferences c ON c.id = t.conference_id
       WHERE t.id = $1`,
      [teamId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Team not found' });
    return res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/teams/:teamId/roster/:playerId — takes the player off this team's roster
teamRouter.delete('/:teamId/roster/:playerId', requireAuth, requireRole('coach', 'admin', 'super_admin'), requireApproved, async (req: Request, res: Response) => {
  try {
    const result = await removeFromRoster(req.user!, req.params.teamId, req.params.playerId);
    if (result === 'not_found') return res.status(404).json({ error: 'Player is not on this roster' });
    if (result === 'forbidden') return res.status(403).json({ error: 'You do not manage this team' });
    return res.status(204).end();
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/teams/:teamId/history — every season of this school with its record
teamRouter.get('/:teamId/history', async (req: Request, res: Response) => {
  try {
    return res.json(UUID.test(req.params.teamId) ? await getTeamHistory(req.params.teamId) : []);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/teams/:teamId/schedule
teamRouter.get('/:teamId/schedule', async (req: Request, res: Response) => {
  const { teamId } = req.params;
  try {
    const result = await pool.query(
      `SELECT g.*,
        hp.school_name AS home_team_name,
        ap.school_name AS away_team_name,
        (SELECT json_agg(json_build_object('period', gp.period_number, 'home', gp.home_score, 'away', gp.away_score) ORDER BY gp.period_number)
         FROM game_periods gp WHERE gp.game_id = g.id) AS periods
       FROM games g
       JOIN teams ht ON ht.id = g.home_team_id
       JOIN programs hp ON hp.id = ht.program_id
       JOIN teams at ON at.id = g.away_team_id
       JOIN programs ap ON ap.id = at.program_id
       WHERE (g.home_team_id = $1 OR g.away_team_id = $1)
         AND g.status != 'cancelled'
       ORDER BY g.game_date`,
      [teamId]
    );
    return res.json(result.rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/teams/:teamId/roster
teamRouter.get('/:teamId/roster', async (req: Request, res: Response) => {
  const { teamId } = req.params;
  try {
    return res.json(await getTeamRoster(teamId));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/teams/:teamId/stats
teamRouter.get('/:teamId/stats', async (req: Request, res: Response) => {
  const { teamId } = req.params;
  try {
    const result = await pool.query(
      `SELECT pl.id, pl.first_name, pl.last_name, pl.jersey_number, pl.position,
        SUM(pgs.goals) AS goals,
        SUM(pgs.assists) AS assists,
        SUM(pgs.shots_on_cage) AS shots_on_cage,
        SUM(pgs.shots_off_cage) AS shots_off_cage,
        SUM(pgs.ground_balls) AS ground_balls,
        SUM(pgs.caused_turnovers) AS caused_turnovers,
        SUM(pgs.saves) AS saves,
        SUM(pgs.goals_allowed) AS goals_allowed,
        SUM(pgs.faceoffs_won) AS faceoffs_won,
        SUM(pgs.faceoffs_attempted) AS faceoffs_attempted,
        SUM(pgs.draw_controls) AS draw_controls,
        COUNT(DISTINCT pgs.game_id) AS games_played
       FROM player_game_stats pgs
       JOIN players pl ON pl.id = pgs.player_id
       WHERE pgs.team_id = $1
       GROUP BY pl.id
       ORDER BY goals DESC`,
      [teamId]
    );
    return res.json(result.rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/teams — admin creates a team for a program/conference/season
teamRouter.post('/', requireAuth, requireRole('super_admin', 'admin'), async (req: Request, res: Response) => {
  const { programId, conferenceId, seasonYear } = req.body;
  if (!programId || !conferenceId || !seasonYear) {
    return res.status(400).json({ error: 'programId, conferenceId, seasonYear required' });
  }
  try {
    const result = await pool.query(
      'INSERT INTO teams (program_id, conference_id, season_year) VALUES ($1, $2, $3) RETURNING *',
      [programId, conferenceId, seasonYear]
    );
    return res.status(201).json(result.rows[0]);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});
