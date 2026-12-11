import { Router, Request, Response } from 'express';
import { pool } from '../db/pool';
import { requireAuth, requireRole } from '../middleware/auth';
import { sendCoachApprovalResult, sendTeamRequestResult } from '../utils/email';
import { decideTeamRequest, listPendingTeamRequests } from '../db/teamRequests';
import { AdminError, decideCoach, promoteToAdmin, saveRecruitingPeriod, searchUsers } from '../db/admin';

export const adminRouter = Router();

// GET /api/admin/recruiting-period — public so the banner shows to unauthenticated users
adminRouter.get('/recruiting-period', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT * FROM recruiting_period ORDER BY updated_at DESC LIMIT 1`
    );
    return res.json(result.rows[0] || null);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// All remaining admin routes require auth + admin role
adminRouter.use(requireAuth, requireRole('admin', 'super_admin'));

// GET /api/admin/pending-coaches
adminRouter.get('/pending-coaches', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT id, email, first_name, last_name, created_at
       FROM users WHERE role = 'coach' AND is_approved = false AND is_verified = true
       ORDER BY created_at`
    );
    return res.json(result.rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/admin/approve-coach
adminRouter.post('/approve-coach', async (req: Request, res: Response) => {
  const { userId, approved } = req.body;
  if (!userId || typeof approved !== 'boolean') {
    return res.status(400).json({ error: 'userId and approved (true or false) required' });
  }
  try {
    const coach = await decideCoach(String(userId), approved);
    if (!coach) return res.status(404).json({ error: 'Coach not found' });
    await sendCoachApprovalResult(coach.email, approved);
    return res.json({ success: true });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/admin/team-requests — coaches waiting for a team to be approved
adminRouter.get('/team-requests', async (_req: Request, res: Response) => {
  try {
    return res.json(await listPendingTeamRequests());
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/admin/team-requests/:requestId — { approved: boolean }
adminRouter.post('/team-requests/:requestId', async (req: Request, res: Response) => {
  if (typeof req.body.approved !== 'boolean') return res.status(400).json({ error: 'approved (true or false) required' });
  try {
    const result = await decideTeamRequest(req.user!.id, req.params.requestId, req.body.approved);
    if (result === 'not_found') return res.status(404).json({ error: 'Request not found' });
    if (result === 'already_decided') return res.status(409).json({ error: 'This request was already decided' });
    // The decision is already saved, so an email problem must not turn this into an error.
    let emailed = true;
    try {
      await sendTeamRequestResult(result.requesterEmail, result.schoolName, result.seasonYear, result.status === 'approved');
    } catch (mailErr) {
      console.error('Team request email failed', mailErr);
      emailed = false;
    }
    return res.json({ status: result.status, emailed });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/admin/recruiting-period
adminRouter.post('/recruiting-period', async (req: Request, res: Response) => {
  const { periodType, startDate, endDate, sport } = req.body;
  if (!periodType || !startDate || !endDate) {
    return res.status(400).json({ error: 'periodType, startDate, endDate required' });
  }
  try {
    return res.json(await saveRecruitingPeriod(req.user!.id, { periodType, startDate, endDate, sport }));
  } catch (err) {
    if (err instanceof AdminError) return res.status(400).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/admin/users?q= — super_admin looks up people to promote
adminRouter.get('/users', requireRole('super_admin'), async (req: Request, res: Response) => {
  try {
    return res.json(await searchUsers(String(req.query.q ?? '')));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/admin/promote — super_admin promotes user to admin
adminRouter.post('/promote', requireRole('super_admin'), async (req: Request, res: Response) => {
  const { userId } = req.body;
  if (!userId) return res.status(400).json({ error: 'userId required' });
  try {
    const promoted = await promoteToAdmin(String(userId));
    if (!promoted) return res.status(404).json({ error: 'User not found' });
    return res.json(promoted);
  } catch (err) {
    if (err instanceof AdminError) return res.status(400).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/admin/programs — all programs for admin management
adminRouter.get('/programs', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT pr.*, l.name AS league_name,
        json_agg(json_build_object('id', pc.user_id, 'name', u.first_name || ' ' || u.last_name, 'is_head', pc.is_head_coach)) AS coaches
       FROM programs pr
       JOIN leagues l ON l.id = pr.league_id
       LEFT JOIN program_coaches pc ON pc.program_id = pr.id
       LEFT JOIN users u ON u.id = pc.user_id
       GROUP BY pr.id, l.name
       ORDER BY pr.school_name`
    );
    return res.json(result.rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});
