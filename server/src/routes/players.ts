import { Router, Request, Response } from 'express';
import multer from 'multer';
import { parse } from 'csv-parse/sync';
import { pool } from '../db/pool';
import { requireAuth, requireRole, requireApproved } from '../middleware/auth';
import { sendPlayerInviteEmail } from '../utils/email';
import { getPlayerStats, getPlayersForUser, setEmailVisibility, linkPlayerRecords, setEmailApproval, getEmailSharing, getPlayer } from '../db/players';
import { AdminError, UUID } from '../db/admin';
import { updatePlayer } from '../db/roster';
import { canManagePlayer, canManageTeam } from '../db/permissions';
import { importRoster, RosterCsvRow, RosterError } from '../db/roster';

export const playerRouter = Router();
const upload = multer({ storage: multer.memoryStorage() });

// GET /api/players/me — the logged-in player's own records (must precede /:playerId)
playerRouter.get('/me', requireAuth, async (req: Request, res: Response) => {
  try {
    return res.json(await getPlayersForUser(req.user!.id));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /api/players/:playerId/email-visibility — player shows or hides their email
playerRouter.patch('/:playerId/email-visibility', requireAuth, requireRole('player'), async (req: Request, res: Response) => {
  const { isPublic } = req.body;
  if (typeof isPublic !== 'boolean') return res.status(400).json({ error: 'isPublic must be true or false' });

  try {
    const updated = await setEmailVisibility(req.user!.id, req.params.playerId, isPublic);
    if (!updated) return res.status(403).json({ error: 'Not authorized' });
    return res.json({ isPublic });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/players/:playerId/email-sharing — for the player and whoever can approve
playerRouter.get('/:playerId/email-sharing', requireAuth, requireApproved, async (req: Request, res: Response) => {
  try {
    const sharing = await getEmailSharing(req.user!, req.params.playerId);
    if (!sharing) return res.status(403).json({ error: 'Not authorized' });
    return res.json(sharing);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// PATCH /api/players/:playerId/email-approval — coach allows or blocks sharing
playerRouter.patch('/:playerId/email-approval', requireAuth, requireRole('coach', 'admin', 'super_admin'), requireApproved, async (req: Request, res: Response) => {
  const { approved } = req.body;
  if (typeof approved !== 'boolean') return res.status(400).json({ error: 'approved must be true or false' });

  try {
    if (!(await canManagePlayer(req.user!, req.params.playerId))) {
      return res.status(403).json({ error: 'Not authorized for this player' });
    }
    await setEmailApproval(req.params.playerId, approved);
    return res.json({ approved });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/players/:playerId — public player profile
// PATCH /api/players/:playerId — a coach (or admin) corrects a player's details
playerRouter.patch('/:playerId', requireAuth, requireRole('coach', 'admin', 'super_admin'), requireApproved, async (req: Request, res: Response) => {
  const { first_name, last_name, jersey_number, position, grad_year } = req.body;
  try {
    const result = await updatePlayer(req.user!, req.params.playerId, { first_name, last_name, jersey_number, position, grad_year });
    if (result === 'not_found') return res.status(404).json({ error: 'Player not found' });
    if (result === 'forbidden') return res.status(403).json({ error: 'You do not manage this player' });
    return res.json(result);
  } catch (err) {
    if (err instanceof AdminError) return res.status(400).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// Must come before '/:playerId', which would otherwise swallow 'csv-template' as an id.
// GET /api/players/csv-template — download blank CSV template
playerRouter.get('/csv-template', requireAuth, requireRole('coach', 'admin', 'super_admin'), (_req: Request, res: Response) => {
  const headers = 'first_name,last_name,jersey_number,position,grad_year,email\n';
  const example = 'John,Smith,22,attack,2026,jsmith@example.com\n';
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="roster_template.csv"');
  return res.send(headers + example);
});

playerRouter.get('/:playerId', async (req: Request, res: Response) => {
  try {
    const player = UUID.test(req.params.playerId) ? await getPlayer(req.params.playerId) : null;
    if (!player) return res.status(404).json({ error: 'Player not found' });
    return res.json(player);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/players/:playerId/stats — career + per season stats
playerRouter.get('/:playerId/stats', async (req: Request, res: Response) => {
  const { playerId } = req.params;
  const { season } = req.query;

  try {
    return res.json(await getPlayerStats(playerId, Number(season) || undefined));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/players/csv-upload — coach uploads roster CSV
playerRouter.post(
  '/csv-upload',
  requireAuth,
  requireRole('coach', 'admin', 'super_admin'),
  requireApproved,
  upload.single('roster'),
  async (req: Request, res: Response) => {
    if (!req.file) return res.status(400).json({ error: 'CSV file required' });
    const { teamId } = req.body;
    if (!teamId) return res.status(400).json({ error: 'teamId required' });

    try {
      if (!(await canManageTeam(req.user!, teamId))) {
        return res.status(403).json({ error: 'Not authorized for this team' });
      }

      let rows: RosterCsvRow[];
      try {
        rows = parse(req.file.buffer, { columns: true, skip_empty_lines: true, trim: true }) as RosterCsvRow[];
      } catch {
        throw new RosterError('The file is not a valid CSV');
      }
      const { imported, schoolName, added } = await importRoster(teamId, rows);

      // The roster is saved at this point, so a mail failure is reported rather than thrown.
      const inviteFailures: string[] = [];
      for (const player of added) {
        try {
          await sendPlayerInviteEmail(player.email, player.name, schoolName);
          await pool.query('UPDATE players SET invite_sent_at = NOW() WHERE id = $1', [player.id]);
        } catch (err) {
          console.error(err);
          inviteFailures.push(player.name);
        }

        // A coach may add someone who already has an account.
        const account = await pool.query<{ id: string }>(
          'SELECT id FROM users WHERE LOWER(email) = $1',
          [player.email]
        );
        if (account.rows.length > 0) await linkPlayerRecords(account.rows[0].id);
      }

      return res.json({ imported, inviteFailures });
    } catch (err) {
      if (err instanceof RosterError) return res.status(400).json({ error: err.message });
      console.error(err);
      return res.status(500).json({ error: 'Server error' });
    }
  }
);
