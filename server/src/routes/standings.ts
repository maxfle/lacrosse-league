import { Router, Request, Response } from 'express';
import { getStandings } from '../db/standings';

export const standingsRouter = Router();

// GET /api/standings?conferenceId=xxx&season=2025
standingsRouter.get('/', async (req: Request, res: Response) => {
  const { conferenceId, season } = req.query;
  if (!conferenceId) return res.status(400).json({ error: 'conferenceId required' });

  const seasonYear = Number(season) || new Date().getFullYear();

  try {
    const rows = await getStandings(String(conferenceId), seasonYear);
    return res.json(rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});
