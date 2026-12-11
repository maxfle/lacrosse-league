import { pool } from './pool';
import { AdminError, UUID } from './admin';

const SPORTS = ['boys_lacrosse', 'girls_lacrosse'];
const LEVELS = ['varsity', 'jv'];

export async function createLeague(input: { name: string; sport: string; state: string }) {
  const name = input.name.trim();
  const state = input.state.trim().toUpperCase();
  if (!name || !/^[A-Z]{2}$/.test(state)) throw new AdminError('A league needs a name and a two-letter state');
  if (!SPORTS.includes(input.sport)) throw new AdminError(`Sport must be one of: ${SPORTS.join(', ')}`);
  const result = await pool.query<{ id: string; name: string }>(
    'INSERT INTO leagues (name, sport, state) VALUES ($1, $2, $3) RETURNING *',
    [name, input.sport, state]
  );
  return result.rows[0];
}

/** Null when the league does not exist. */
export async function addConference(leagueId: string, input: { name: string; level: string; displayOrder?: number }) {
  const name = input.name.trim();
  if (!name) throw new AdminError('A conference needs a name');
  if (!LEVELS.includes(input.level)) throw new AdminError(`Level must be one of: ${LEVELS.join(', ')}`);
  if (!UUID.test(leagueId)) return null;
  const exists = await pool.query('SELECT 1 FROM leagues WHERE id = $1', [leagueId]);
  if (exists.rows.length === 0) return null;
  const result = await pool.query<{ id: string; name: string }>(
    'INSERT INTO conferences (league_id, name, level, display_order) VALUES ($1, $2, $3, $4) RETURNING *',
    [leagueId, name, input.level, Number.isInteger(input.displayOrder) ? input.displayOrder : 0]
  );
  return result.rows[0];
}
