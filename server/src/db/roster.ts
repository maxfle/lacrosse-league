import { pool } from './pool';
import { Actor, canManagePlayer, canManageTeam } from './permissions';
import { AdminError, UUID } from './admin';

const POSITIONS = ['attack', 'midfield', 'defense', 'goalie', 'faceoff_specialist', 'lsm'];

export interface RosterCsvRow {
  first_name: string;
  last_name: string;
  jersey_number: string;
  position: string;
  grad_year: string;
  email: string;
}

/** A problem with the uploaded file that the coach can fix. */
export class RosterError extends Error {}

export interface ImportResult {
  imported: number;
  schoolName: string;
  added: { id: string; name: string; email: string }[];
}

function validate(row: RosterCsvRow, line: number) {
  const fail = (reason: string) => { throw new RosterError(`Row ${line}: ${reason}`); };
  if (!row.first_name || !row.last_name || !row.email) fail('first_name, last_name and email are required');
  if (!/^\d{1,3}$/.test(row.jersey_number)) fail('jersey_number must be a number');
  if (!POSITIONS.includes(row.position)) fail(`position must be one of ${POSITIONS.join(', ')}`);
  if (!/^\d{4}$/.test(row.grad_year)) fail('grad_year must be a four digit year');
}

/** All or nothing: creates or updates each player and puts them on this team's season roster. */
export async function importRoster(teamId: string, rows: RosterCsvRow[]): Promise<ImportResult> {
  // Row 1 of the file is the header.
  rows.forEach((row, index) => validate(row, index + 2));

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const team = (await client.query<{ program_id: string; season_year: number; school_name: string }>(
      `SELECT t.program_id, t.season_year, p.school_name
       FROM teams t JOIN programs p ON p.id = t.program_id WHERE t.id = $1`,
      [teamId]
    )).rows[0];
    if (!team) throw new RosterError('Team not found');

    const added: ImportResult['added'] = [];
    for (const row of rows) {
      const email = row.email.toLowerCase();
      const values = [row.first_name, row.last_name, row.jersey_number, row.position, Number(row.grad_year)];
      let playerId = (await client.query<{ id: string }>(
        'SELECT id FROM players WHERE LOWER(invite_email) = $1 AND program_id = $2',
        [email, team.program_id]
      )).rows[0]?.id;

      if (playerId) {
        await client.query(
          `UPDATE players SET first_name=$1, last_name=$2, jersey_number=$3, position=$4, grad_year=$5, updated_at=NOW()
           WHERE id=$6`,
          [...values, playerId]
        );
      } else {
        playerId = (await client.query<{ id: string }>(
          `INSERT INTO players (first_name, last_name, jersey_number, position, grad_year, program_id, invite_email)
           VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
          [...values, team.program_id, email]
        )).rows[0].id;
        added.push({ id: playerId, name: `${row.first_name} ${row.last_name}`, email });
      }

      await client.query(
        `INSERT INTO roster_entries (team_id, player_id, season_year) VALUES ($1, $2, $3)
         ON CONFLICT (team_id, player_id, season_year) DO NOTHING`,
        [teamId, playerId, team.season_year]
      );
    }
    await client.query('COMMIT');
    return { imported: rows.length, schoolName: team.school_name, added };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export interface ManagedRosterRow {
  id: string;
  first_name: string;
  last_name: string;
  jersey_number: string;
  position: string;
  grad_year: number;
  email: string;
  email_requested: boolean;
  email_approved: boolean;
}

/** Private roster view for the team's coach and admins. */
export async function getManagedRoster(teamId: string): Promise<ManagedRosterRow[]> {
  const result = await pool.query<ManagedRosterRow>(
    `SELECT pl.id, pl.first_name, pl.last_name, pl.jersey_number, pl.position, pl.grad_year,
      pl.invite_email AS email, pl.email_public AS email_requested, pl.email_coach_approved AS email_approved
     FROM roster_entries re
     JOIN players pl ON pl.id = re.player_id
     WHERE re.team_id = $1
     ORDER BY pl.jersey_number::int`,
    [teamId]
  );
  return result.rows;
}

export interface PlayerEdit {
  first_name?: string;
  last_name?: string;
  jersey_number?: string;
  position?: string;
  grad_year?: number;
}

/** Corrects a player's basic details. Only the fields provided change. */
export async function updatePlayer(actor: Actor, playerId: string, edit: PlayerEdit): Promise<ManagedPlayerRow | 'forbidden' | 'not_found'> {
  if (!UUID.test(playerId)) return 'not_found';
  const exists = await pool.query('SELECT 1 FROM players WHERE id = $1', [playerId]);
  if (exists.rows.length === 0) return 'not_found';
  if (!(await canManagePlayer(actor, playerId))) return 'forbidden';

  for (const field of ['first_name', 'last_name'] as const) {
    if (edit[field] !== undefined && !edit[field]!.trim()) throw new AdminError('Names cannot be blank');
  }
  if (edit.jersey_number !== undefined && !/^\d{1,3}$/.test(edit.jersey_number.trim())) {
    throw new AdminError('The jersey number must be a number up to 999');
  }
  if (edit.position !== undefined && !POSITIONS.includes(edit.position)) {
    throw new AdminError(`Position must be one of: ${POSITIONS.join(', ')}`);
  }
  if (edit.grad_year !== undefined && (!Number.isInteger(edit.grad_year) || edit.grad_year < 2000 || edit.grad_year > 2100)) {
    throw new AdminError('Enter a graduation year such as 2028');
  }
  const result = await pool.query<ManagedPlayerRow>(
    `UPDATE players SET
       first_name = COALESCE($2, first_name), last_name = COALESCE($3, last_name),
       jersey_number = COALESCE($4, jersey_number), position = COALESCE($5::player_position, position),
       grad_year = COALESCE($6, grad_year), updated_at = NOW()
     WHERE id = $1
     RETURNING id, first_name, last_name, jersey_number, position, grad_year`,
    [playerId, edit.first_name?.trim() ?? null, edit.last_name?.trim() ?? null, edit.jersey_number?.trim() ?? null, edit.position ?? null, edit.grad_year ?? null]
  );
  return result.rows[0];
}

export type ManagedPlayerRow = Pick<ManagedRosterRow, 'id' | 'first_name' | 'last_name' | 'jersey_number' | 'position' | 'grad_year'>;

/** Takes a player off one team's roster. The player and their past stats stay on record. */
export async function removeFromRoster(actor: Actor, teamId: string, playerId: string): Promise<'removed' | 'forbidden' | 'not_found'> {
  if (!UUID.test(teamId) || !UUID.test(playerId)) return 'not_found';
  if (!(await canManageTeam(actor, teamId))) return 'forbidden';
  const result = await pool.query('DELETE FROM roster_entries WHERE team_id = $1 AND player_id = $2', [teamId, playerId]);
  return result.rowCount ? 'removed' : 'not_found';
}
