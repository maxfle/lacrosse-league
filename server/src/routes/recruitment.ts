import { Router, Request, Response } from 'express';
import { pool } from '../db/pool';
import { requireAuth, requireRole, requireApproved, optionalAuth } from '../middleware/auth';
import { canManagePlayer } from '../db/permissions';
import { getRecruitmentProfile, saveRecruitmentProfile, addHighlightLink, ProfileError, requestPublic, setVisibility } from '../db/recruitment';
import { UUID } from '../db/admin';
import { sendProfileVisibilityChanged, sendProfilePublicRequest } from '../utils/email';

export const recruitmentRouter = Router();

// GET /api/recruitment/:playerId — public profiles (no account needed), your own, or one you manage
recruitmentRouter.get('/:playerId', optionalAuth, async (req: Request, res: Response) => {
  try {
    if (!UUID.test(req.params.playerId)) return res.status(404).json({ error: 'Recruitment profile not found' });
    const profile = await getRecruitmentProfile(req.user ?? null, req.params.playerId);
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

// POST /api/recruitment/:playerId/request-public — player asks their coach to make the profile public
recruitmentRouter.post('/:playerId/request-public', requireAuth, requireRole('player'), async (req: Request, res: Response) => {
  try {
    const result = UUID.test(req.params.playerId) ? await requestPublic(req.user!.id, req.params.playerId) : null;
    if (!result) return res.status(403).json({ error: 'Not authorized' });
    if (result === 'no_profile') return res.status(400).json({ error: 'Save your profile first, then ask your coach to make it public' });
    await Promise.all(result.coachEmails.map((email) => sendProfilePublicRequest(email, result.name)));
    return res.json({ message: 'Request sent to your coach' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /api/recruitment/:playerId/visibility — coach approves (or removes) public access
recruitmentRouter.patch('/:playerId/visibility', requireAuth, requireRole('coach', 'admin', 'super_admin'), requireApproved, async (req: Request, res: Response) => {
  const { isPublic } = req.body;
  if (typeof isPublic !== 'boolean') return res.status(400).json({ error: 'isPublic (true or false) required' });
  try {
    const result = UUID.test(req.params.playerId) ? await setVisibility(req.user!, req.params.playerId, isPublic) : 'not_found';
    if (result === 'forbidden') return res.status(403).json({ error: 'Not authorized for this player' });
    if (result === 'not_found') return res.status(404).json({ error: 'Profile not found' });
    if (result === 'not_requested') return res.status(409).json({ error: 'The player has not asked for this profile to be public yet' });

    const playerEmail = await pool.query(
      'SELECT u.email FROM players pl JOIN users u ON u.id = pl.user_id WHERE pl.id = $1', [req.params.playerId]
    );
    if (playerEmail.rows.length > 0) await sendProfileVisibilityChanged(playerEmail.rows[0].email, isPublic);
    return res.json(result);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});
