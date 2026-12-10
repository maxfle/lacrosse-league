import { Router, Request, Response } from 'express';
import { pool } from '../db/pool';
import { requireAuth, requireRole, requireApproved } from '../middleware/auth';
import { canManagePlayer } from '../db/permissions';
import { getRecruitmentProfile, saveRecruitmentProfile, addHighlightLink, ProfileError } from '../db/recruitment';
import { sendProfileVisibilityChanged, sendProfilePublicRequest } from '../utils/email';

export const recruitmentRouter = Router();

// GET /api/recruitment/:playerId — public profiles, your own, or one you manage
recruitmentRouter.get('/:playerId', requireAuth, async (req: Request, res: Response) => {
  try {
    const profile = await getRecruitmentProfile(req.user!, req.params.playerId);
    if (profile === 'not_found') return res.status(404).json({ error: 'Recruitment profile not found' });
    if (profile === 'private') return res.status(403).json({ error: 'This profile is private' });
    return res.json(profile);
  } catch (err) {
    if (err instanceof ProfileError) return res.status(400).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/recruitment — player creates or updates their profile
recruitmentRouter.post('/', requireAuth, requireRole('player'), async (req: Request, res: Response) => {
  const { playerId } = req.body;
  if (!playerId) return res.status(400).json({ error: 'playerId required' });

  try {
    const profile = await saveRecruitmentProfile(req.user!.id, playerId, req.body);
    if (!profile) return res.status(403).json({ error: 'Not authorized' });
    return res.json(profile);
  } catch (err) {
    if (err instanceof ProfileError) return res.status(400).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/recruitment/:playerId/highlight-links
recruitmentRouter.post('/:playerId/highlight-links', requireAuth, requireRole('player'), async (req: Request, res: Response) => {
  const { url, label } = req.body;
  if (!url) return res.status(400).json({ error: 'url required' });

  try {
    const link = await addHighlightLink(req.user!.id, req.params.playerId, url, label);
    if (!link) return res.status(403).json({ error: 'Not authorized' });
    return res.status(201).json(link);
  } catch (err) {
    if (err instanceof ProfileError) return res.status(400).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/recruitment/:playerId/request-public — player requests their profile be made public
recruitmentRouter.post('/:playerId/request-public', requireAuth, requireRole('player'), async (req: Request, res: Response) => {
  const { playerId } = req.params;
  try {
    const playerResult = await pool.query(
      `SELECT pl.first_name, pl.last_name, u.email AS coach_email
       FROM players pl
       JOIN program_coaches pc ON pc.program_id = pl.program_id AND pc.is_head_coach = true
       JOIN users u ON u.id = pc.user_id
       WHERE pl.id = $1 AND pl.user_id = $2`,
      [playerId, req.user!.id]
    );
    if (playerResult.rows.length === 0) return res.status(403).json({ error: 'Not authorized' });

    const { first_name, last_name, coach_email } = playerResult.rows[0];
    await sendProfilePublicRequest(coach_email, `${first_name} ${last_name}`);
    return res.json({ message: 'Request sent to your coach' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /api/recruitment/:playerId/visibility — coach toggles profile visibility
recruitmentRouter.patch('/:playerId/visibility', requireAuth, requireRole('coach', 'admin', 'super_admin'), requireApproved, async (req: Request, res: Response) => {
  const { playerId } = req.params;
  const { isPublic } = req.body;
  if (isPublic === undefined) return res.status(400).json({ error: 'isPublic required' });

  try {
    if (!(await canManagePlayer(req.user!, playerId))) {
      return res.status(403).json({ error: 'Not authorized for this player' });
    }
    const result = await pool.query(
      `UPDATE recruitment_profiles SET is_public = $1, updated_at = NOW()
       WHERE player_id = $2 RETURNING *`,
      [isPublic, playerId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Profile not found' });

    // Notify player
    const playerEmail = await pool.query(
      `SELECT u.email FROM players pl JOIN users u ON u.id = pl.user_id WHERE pl.id = $1`,
      [playerId]
    );
    if (playerEmail.rows.length > 0) {
      await sendProfileVisibilityChanged(playerEmail.rows[0].email, isPublic);
    }

    return res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});
