import bcrypt from 'bcryptjs';
import { pool } from './pool';

// Local-only accounts and a made-up roster for clicking through each role.
// Inserts directly so no verification or invite email is sent.
const SCHOOL = 'Brophy Prep';

const ACCOUNTS = [
  { email: 'test.super@example.com', first: 'Test', last: 'Super', role: 'super_admin' },
  { email: 'test.admin@example.com', first: 'Test', last: 'Admin', role: 'admin' },
  { email: 'test.coach@example.com', first: 'Test', last: 'Coach', role: 'coach' },
  { email: 'test.player@example.com', first: 'Alex', last: 'Sample', role: 'player' },
];

const ROSTER = [
  { first: 'Alex', last: 'Sample', number: '1', position: 'attack', gradYear: 2027, email: 'test.player@example.com' },
  { first: 'Ben', last: 'Placeholder', number: '7', position: 'attack', gradYear: 2028, email: 'player.7@example.com' },
  { first: 'Cal', last: 'Fixture', number: '11', position: 'midfield', gradYear: 2027, email: 'player.11@example.com' },
  { first: 'Dev', last: 'Mockley', number: '15', position: 'midfield', gradYear: 2029, email: 'player.15@example.com' },
  { first: 'Eli', last: 'Testerson', number: '22', position: 'defense', gradYear: 2027, email: 'player.22@example.com' },
  { first: 'Finn', last: 'Demo', number: '30', position: 'goalie', gradYear: 2028, email: 'player.30@example.com' },
];

async function seedTestAccounts() {
  const password = process.env.SEED_TEST_PASSWORD;
  if (process.env.NODE_ENV === 'production') throw new Error('Test accounts are for local development only');
  if (!password) throw new Error('Set SEED_TEST_PASSWORD to seed test accounts');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const passwordHash = await bcrypt.hash(password, 12);

    const userIds = new Map<string, string>();
    for (const a of ACCOUNTS) {
      const result = await client.query<{ id: string }>(
        `INSERT INTO users (email, password_hash, first_name, last_name, role, is_verified, is_approved)
         VALUES ($1, $2, $3, $4, $5, true, true)
         ON CONFLICT (email) DO UPDATE SET password_hash = $2
         RETURNING id`,
        [a.email, passwordHash, a.first, a.last, a.role]
      );
      userIds.set(a.email, result.rows[0].id);
    }

    const team = (await client.query<{ id: string; program_id: string; season_year: number }>(
      `SELECT t.id, t.program_id, t.season_year FROM teams t
       JOIN programs p ON p.id = t.program_id
       WHERE p.school_name = $1
       ORDER BY t.season_year DESC LIMIT 1`,
      [SCHOOL]
    )).rows[0];
    if (!team) throw new Error(`No team for ${SCHOOL}. Run db:seed:arizona first.`);

    await client.query(
      `INSERT INTO program_coaches (program_id, user_id, is_head_coach) VALUES ($1, $2, true)
       ON CONFLICT (program_id, user_id) DO NOTHING`,
      [team.program_id, userIds.get('test.coach@example.com')]
    );

    await client.query(
      `DELETE FROM players WHERE program_id = $1 AND invite_email = ANY($2)`,
      [team.program_id, ROSTER.map((p) => p.email)]
    );
    for (const p of ROSTER) {
      const player = (await client.query<{ id: string }>(
        `INSERT INTO players (user_id, program_id, first_name, last_name, jersey_number, position, grad_year, invite_email)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
        [userIds.get(p.email) ?? null, team.program_id, p.first, p.last, p.number, p.position, p.gradYear, p.email]
      )).rows[0];
      await client.query(
        `INSERT INTO roster_entries (team_id, player_id, season_year) VALUES ($1, $2, $3)`,
        [team.id, player.id, team.season_year]
      );
    }

    await client.query('COMMIT');
    console.log(`Seeded ${ACCOUNTS.length} accounts and ${ROSTER.length} players on ${SCHOOL}.`);
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

seedTestAccounts().catch((err) => {
  console.error(err);
  process.exit(1);
});
