import { pool } from './pool';
import { AdminError, UUID } from './admin';

export interface TeamRequestInput { schoolName: string; city?: string; conferenceId: string; seasonYear: number }

export interface TeamRequestRow {
  id: string;
  school_name: string;
  city: string | null;
  conference_id: string;
  conference_name: string;
  season_year: number;
  status: 'pending' | 'approved' | 'rejected';
  created_at: string;
}

export type PendingTeamRequest = TeamRequestRow & { requester_name: string; requester_email: string };

const SELECT = `SELECT r.id, r.school_name, r.city, r.conference_id, c.name AS conference_name,
    r.season_year, r.status, r.created_at
  FROM team_requests r JOIN conferences c ON c.id = r.conference_id`;

export async function requestTeam(userId: string, input: TeamRequestInput): Promise<TeamRequestRow> {
  const schoolName = input.schoolName.trim();
  if (!schoolName) throw new AdminError('Enter the school name');
  if (!Number.isInteger(input.seasonYear) || input.seasonYear < 2000 || input.seasonYear > 2100) {
    throw new AdminError('Enter a season year such as 2027');
  }
  if (!UUID.test(input.conferenceId)) throw new AdminError('Choose a conference');
  const conference = await pool.query('SELECT 1 FROM conferences WHERE id = $1', [input.conferenceId]);
  if (conference.rows.length === 0) throw new AdminError('Choose a conference');
  const duplicate = await pool.query(
    `SELECT 1 FROM team_requests WHERE requested_by = $1 AND status = 'pending'
       AND lower(school_name) = lower($2) AND conference_id = $3 AND season_year = $4`,
    [userId, schoolName, input.conferenceId, input.seasonYear]
  );
  if (duplicate.rows.length > 0) throw new AdminError('You already have a pending request for this team');

  const inserted = await pool.query<{ id: string }>(
    `INSERT INTO team_requests (requested_by, school_name, city, conference_id, season_year)
     VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [userId, schoolName, input.city?.trim() || null, input.conferenceId, input.seasonYear]
  );
  const row = await pool.query<TeamRequestRow>(`${SELECT} WHERE r.id = $1`, [inserted.rows[0].id]);
  return row.rows[0];
}

export async function listMyTeamRequests(userId: string): Promise<TeamRequestRow[]> {
  const result = await pool.query<TeamRequestRow>(`${SELECT} WHERE r.requested_by = $1 ORDER BY r.created_at DESC`, [userId]);
  return result.rows;
}

export async function listPendingTeamRequests(): Promise<PendingTeamRequest[]> {
  const result = await pool.query<PendingTeamRequest>(
    `SELECT r.id, r.school_name, r.city, r.conference_id, c.name AS conference_name, r.season_year, r.status, r.created_at,
        u.first_name || ' ' || u.last_name AS requester_name, u.email AS requester_email
     FROM team_requests r
     JOIN conferences c ON c.id = r.conference_id
     JOIN users u ON u.id = r.requested_by
     WHERE r.status = 'pending' ORDER BY r.created_at`
  );
  return result.rows;
}

export interface DecidedRequest { status: 'approved' | 'rejected'; schoolName: string; requesterEmail: string; seasonYear: number }
type Decision = DecidedRequest | 'not_found' | 'already_decided';

/**
 * Approving adds the school (reusing one with the same name in the league), the team for that
 * season, and links the requester as a coach. It all happens in one transaction so a failure
 * never leaves half a team behind.
 */
export async function decideTeamRequest(adminId: string, requestId: string, approved: boolean): Promise<Decision> {
  if (!UUID.test(requestId)) return 'not_found';
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const found = await client.query<{
      requested_by: string; school_name: string; city: string | null; conference_id: string;
      season_year: number; status: string; league_id: string; requester_email: string;
    }>(
      `SELECT r.*, c.league_id, u.email AS requester_email FROM team_requests r
       JOIN conferences c ON c.id = r.conference_id JOIN users u ON u.id = r.requested_by
       WHERE r.id = $1 FOR UPDATE OF r`,
      [requestId]
    );
    const req = found.rows[0];
    if (!req) { await client.query('ROLLBACK'); return 'not_found'; }
    if (req.status !== 'pending') { await client.query('ROLLBACK'); return 'already_decided'; }

    if (approved) {
      const existing = await client.query<{ id: string }>(
        'SELECT id FROM programs WHERE league_id = $1 AND lower(school_name) = lower($2) LIMIT 1',
        [req.league_id, req.school_name]
      );
      const programId = existing.rows[0]?.id ?? (await client.query<{ id: string }>(
        'INSERT INTO programs (league_id, school_name, city, state) VALUES ($1, $2, $3, (SELECT state FROM leagues WHERE id = $1)) RETURNING id',
        [req.league_id, req.school_name, req.city]
      )).rows[0].id;
      await client.query(
        `INSERT INTO teams (program_id, conference_id, season_year) VALUES ($1, $2, $3)
         ON CONFLICT (program_id, conference_id, season_year) DO UPDATE SET is_active = true`,
        [programId, req.conference_id, req.season_year]
      );
      const hasCoaches = await client.query('SELECT 1 FROM program_coaches WHERE program_id = $1', [programId]);
      await client.query(
        `INSERT INTO program_coaches (program_id, user_id, is_head_coach) VALUES ($1, $2, $3)
         ON CONFLICT (program_id, user_id) DO NOTHING`,
        [programId, req.requested_by, hasCoaches.rows.length === 0]
      );
    }
    const status = approved ? 'approved' : 'rejected';
    await client.query('UPDATE team_requests SET status = $2, decided_by = $3, decided_at = NOW() WHERE id = $1', [requestId, status, adminId]);
    await client.query('COMMIT');
    return { status, schoolName: req.school_name, requesterEmail: req.requester_email, seasonYear: req.season_year };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
