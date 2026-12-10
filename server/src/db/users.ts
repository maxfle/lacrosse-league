import { pool } from './pool';
import { linkPlayerRecords } from './players';

export async function verifyEmail(token: string): Promise<boolean> {
  const result = await pool.query<{ id: string }>(
    `UPDATE users SET is_verified = true, verification_token = NULL
     WHERE verification_token = $1 RETURNING id`,
    [token]
  );
  if (result.rows.length === 0) return false;
  await linkPlayerRecords(result.rows[0].id);
  return true;
}
