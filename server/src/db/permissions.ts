import { pool } from './pool';
import type { AuthUser } from '../middleware/auth';

export type Actor = Pick<AuthUser, 'id' | 'role'>;

export const isAdmin = (actor: Actor) => actor.role === 'admin' || actor.role === 'super_admin';

/** Admins manage every player; coaches only those in a program they coach. */
export async function canManagePlayer(actor: Actor, playerId: string): Promise<boolean> {
  if (isAdmin(actor)) return true;
  if (actor.role !== 'coach') return false;
  const result = await pool.query(
    `SELECT 1 FROM players pl
     JOIN program_coaches pc ON pc.program_id = pl.program_id
     WHERE pl.id = $1 AND pc.user_id = $2`,
    [playerId, actor.id]
  );
  return result.rows.length > 0;
}
