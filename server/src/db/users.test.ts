import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import bcrypt from 'bcryptjs';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { passwordProblem, signInWithGoogle } from './users';

let fx: TeamFixture;

beforeAll(async () => {
  fx = await createTeamFixture();
});

afterAll(async () => {
  await fx.cleanup();
  await pool.end();
});

describe('passwordProblem', () => {
  it('accepts a normal password', () => {
    expect(passwordProblem('correct horse battery')).toBeNull();
  });

  it('rejects short passwords', () => {
    expect(passwordProblem('short')).toMatch(/at least 8/);
  });

  it('rejects passwords longer than bcrypt reads (72 bytes)', () => {
    expect(passwordProblem('a'.repeat(73))).toMatch(/72/);
  });
});

const profile = (email: string) => ({ googleId: `g-${randomUUID()}`, email, firstName: 'G', lastName: 'User', emailVerified: true });

describe('signInWithGoogle', () => {
  it('creates a verified player the first time', async () => {
    const email = `${randomUUID()}@example.com`;
    const user = await signInWithGoogle(profile(email));
    expect(user).toMatchObject({ email, role: 'player', is_verified: true });
    await pool.query('DELETE FROM users WHERE id = $1', [user.id]);
  });

  it('takes over an unverified password account, so whoever registered it first loses access', async () => {
    const email = `${randomUUID()}@example.com`;
    const squatter = await pool.query<{ id: string }>(
      `INSERT INTO users (email, password_hash, first_name, last_name, role, is_verified, verification_token)
       VALUES ($1, $2, 'Sq', 'Uatter', 'player', false, 'tok') RETURNING id`,
      [email, await bcrypt.hash('squatter-password', 4)]
    );
    const user = await signInWithGoogle(profile(email));
    expect(user.id).toBe(squatter.rows[0].id);
    const { rows } = await pool.query('SELECT password_hash, is_verified, verification_token, google_id FROM users WHERE id = $1', [user.id]);
    expect(rows[0]).toMatchObject({ password_hash: null, is_verified: true, verification_token: null });
    expect(rows[0].google_id).toBeTruthy();
    await pool.query('DELETE FROM users WHERE id = $1', [user.id]);
  });

  it('keeps the password of a verified account when linking Google', async () => {
    const owner = await fx.addUser({ role: 'coach' });
    await pool.query('UPDATE users SET password_hash = $2 WHERE id = $1', [owner.id, 'hash']);
    const user = await signInWithGoogle(profile(owner.email));
    expect(user.id).toBe(owner.id);
    const { rows } = await pool.query('SELECT password_hash, role FROM users WHERE id = $1', [owner.id]);
    expect(rows[0]).toEqual({ password_hash: 'hash', role: 'coach' });
  });

  it('refuses an email address Google has not verified', async () => {
    await expect(signInWithGoogle({ ...profile(`${randomUUID()}@example.com`), emailVerified: false })).rejects.toThrow(/verified/);
  });
});
