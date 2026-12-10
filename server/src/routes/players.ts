import { Router, Request, Response } from 'express';
import multer from 'multer';
import { parse } from 'csv-parse/sync';
import { pool } from '../db/pool';
import { requireAuth, requireRole, requireApproved } from '../middleware/auth';
import { sendPlayerInviteEmail } from '../utils/email';
import { getPlayerStats, getPlayersForUser, setEmailVisibility, linkPlayerRecords, setEmailApproval, getEmailSharing } from '../db/players';
import { canManagePlayer } from '../db/permissions';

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
playerRouter.get('/:playerId', async (req: Request, res: Response) => {
  const { playerId } = req.params;
  try {
    const result = await pool.query(
      `SELECT pl.id, pl.first_name, pl.last_name, pl.jersey_number, pl.position, pl.grad_year,
        pl.program_id, p.school_name,
        CASE WHEN pl.email_public AND pl.email_coach_approved THEN pl.invite_email END AS email
       FROM players pl
       JOIN programs p ON p.id = pl.program_id
       WHERE pl.id = $1 AND pl.is_active = true`,
      [playerId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Player not found' });
    return res.json(result.rows[0]);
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
      const records = parse(req.file.buffer, {
        columns: true,
        skip_empty_lines: true,
        trim: true,
      }) as Array<{
        first_name: string;
        last_name: string;
        jersey_number: string;
        position: string;
        grad_year: string;
        email: string;
      }>;

      // Verify coach owns this team
      const teamCheck = await pool.query(
        `SELECT t.program_id FROM teams t
         JOIN program_coaches pc ON pc.program_id = t.program_id
         WHERE t.id = $1 AND pc.user_id = $2`,
        [teamId, req.user!.id]
      );
      if (teamCheck.rows.length === 0 && !['admin', 'super_admin'].includes(req.user!.role)) {
        return res.status(403).json({ error: 'Not authorized for this team' });
      }

      const programId = teamCheck.rows[0]?.program_id;
      const seasonYear = new Date().getFullYear();
      const results = [];

      for (const row of records) {
        if (!row.first_name || !row.last_name || !row.email) continue;

        // Upsert player by email within program
        const existing = await pool.query(
          'SELECT id FROM players WHERE invite_email = $1 AND program_id = $2',
          [row.email.toLowerCase(), programId]
        );

        let playerId: string;
        if (existing.rows.length > 0) {
          playerId = existing.rows[0].id;
          await pool.query(
            `UPDATE players SET first_name=$1, last_name=$2, jersey_number=$3, position=$4, grad_year=$5, updated_at=NOW()
             WHERE id=$6`,
            [row.first_name, row.last_name, row.jersey_number, row.position, Number(row.grad_year), playerId]
          );
        } else {
          const newPlayer = await pool.query(
            `INSERT INTO players (program_id, first_name, last_name, jersey_number, position, grad_year, invite_email)
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
            [programId, row.first_name, row.last_name, row.jersey_number, row.position, Number(row.grad_year), row.email.toLowerCase()]
          );
          playerId = newPlayer.rows[0].id;

          // Send invite email
          await sendPlayerInviteEmail(row.email, `${row.first_name} ${row.last_name}`, teamId);
          await pool.query('UPDATE players SET invite_sent_at = NOW() WHERE id = $1', [playerId]);

          const account = await pool.query<{ id: string }>(
            'SELECT id FROM users WHERE LOWER(email) = $1',
            [row.email.toLowerCase()]
          );
          if (account.rows.length > 0) await linkPlayerRecords(account.rows[0].id);
        }

        // Add to roster for this season if not already there
        await pool.query(
          `INSERT INTO roster_entries (team_id, player_id, season_year)
           VALUES ($1, $2, $3)
           ON CONFLICT (team_id, player_id, season_year) DO NOTHING`,
          [teamId, playerId, seasonYear]
        );

        results.push({ playerId, name: `${row.first_name} ${row.last_name}` });
      }

      return res.json({ imported: results.length, players: results });
    } catch (err) {
      console.error(err);
      return res.status(500).json({ error: 'Server error' });
    }
  }
);

// GET /api/players/csv-template — download blank CSV template
playerRouter.get('/csv-template', requireAuth, requireRole('coach', 'admin', 'super_admin'), (_req: Request, res: Response) => {
  const headers = 'first_name,last_name,jersey_number,position,grad_year,email\n';
  const example = 'John,Smith,22,attack,2026,jsmith@email.com\n';
  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="roster_template.csv"');
  return res.send(headers + example);
});
