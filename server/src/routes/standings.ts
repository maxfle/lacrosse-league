import { Router, Request, Response } from 'express';
import { getStandings, getStandingsSeasons } from '../db/standings';

export const standingsRouter = Router();

// GET /api/standings/seasons
standingsRouter.get('/seasons', async (_req: Request, res: Response) => {
  try {
    return res.json(await getStandingsSeasons());
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/standings?conferenceId=xxx&season=2025
// Without a season, uses the latest one that has completed games.
standingsRouter.get('/', async (req: Request, res: Response) => {
  const { conferenceId, season } = req.query;
  if (!conferenceId) return res.status(400).json({ error: 'conferenceId required' });

  try {
    const seasonYear =
      Number(season) || (await getStandingsSeasons())[0] || new Date().getFullYear();
    const rows = await getStandings(String(conferenceId), seasonYear);
    return res.json(rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});
