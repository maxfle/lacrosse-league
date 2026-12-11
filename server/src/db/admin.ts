import { pool } from './pool';

export class AdminError extends Error {}

const PERIOD_TYPES = ['dead', 'no_contact', 'contact', 'evaluation'] as const;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface RecruitingPeriodInput {
  periodType: string;
  startDate: string;
  endDate: string;
  sport?: string;
}

export interface RecruitingPeriodRow {
  id: string;
  period_type: string;
  start_date: string;
  end_date: string;
}

function isRealDate(value: string): boolean {
  return DATE.test(value) && !Number.isNaN(Date.parse(value));
}

/** Saves the NCAA period shown in the site banner, rejecting values the database would choke on. */
export async function saveRecruitingPeriod(userId: string, input: RecruitingPeriodInput): Promise<RecruitingPeriodRow> {
  if (!(PERIOD_TYPES as readonly string[]).includes(input.periodType)) {
    throw new AdminError(`Period type must be one of: ${PERIOD_TYPES.join(', ')}`);
  }
  if (!isRealDate(input.startDate) || !isRealDate(input.endDate)) {
    throw new AdminError('Dates must look like 2026-06-15');
  }
  // YYYY-MM-DD strings sort the same way as the dates they describe.
  if (input.endDate < input.startDate) {
    throw new AdminError('The end date cannot be before the start date');
  }
  const result = await pool.query<RecruitingPeriodRow>(
    `INSERT INTO recruiting_period (period_type, start_date, end_date, sport, updated_by)
     VALUES ($1, $2, $3, $4, $5) RETURNING *`,
    [input.periodType, input.startDate, input.endDate, input.sport || 'boys_lacrosse', userId]
  );
  return result.rows[0];
}

/** Makes a user an admin. Admins and super admins are left alone so nobody is demoted by accident. */
export async function promoteToAdmin(userId: string) {
  if (!UUID.test(userId)) return null;
  const existing = await pool.query<{ role: string }>('SELECT role FROM users WHERE id = $1', [userId]);
  if (existing.rows.length === 0) return null;
  if (existing.rows[0].role === 'super_admin') throw new AdminError('A super admin cannot be changed');
  const result = await pool.query(
    `UPDATE users SET role = 'admin' WHERE id = $1 RETURNING id, email, first_name, last_name, role`,
    [userId]
  );
  return result.rows[0] as { id: string; email: string; first_name: string; last_name: string; role: string };
}

export function webAddress(value: string | undefined, what: string): string | null {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return null;
  let url: URL;
  try { url = new URL(trimmed); } catch { throw new AdminError(`${what} must be a full web address`); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new AdminError(`${what} must start with https://`);
  return trimmed;
}

export interface FoundUser { id: string; email: string; first_name: string; last_name: string; role: string }

/** Users who could be promoted: matches name or email, never admins or super admins. */
export async function searchUsers(query: string): Promise<FoundUser[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const like = `%${q.replace(/[\\%_]/g, '\\$&')}%`;
  const result = await pool.query<FoundUser>(
    `SELECT id, email, first_name, last_name, role FROM users
     WHERE role NOT IN ('admin', 'super_admin')
       AND (email ILIKE $1 OR (first_name || ' ' || last_name) ILIKE $1)
     ORDER BY last_name, first_name LIMIT 20`,
    [like]
  );
  return result.rows;
}

/** Approves or rejects a coach account. Null if there is no such coach. */
export async function decideCoach(userId: string, approved: boolean) {
  if (!UUID.test(userId)) return null;
  const result = await pool.query<{ email: string; first_name: string; last_name: string }>(
    `UPDATE users SET is_approved = $1 WHERE id = $2 AND role = 'coach' RETURNING email, first_name, last_name`,
    [approved, userId]
  );
  return result.rows[0] ?? null;
}
