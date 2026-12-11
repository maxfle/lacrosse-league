import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import bcrypt from 'bcryptjs';
import { pool } from './pool';
import { verifyEmail } from './users';
import { AuthError, checkLogin, registerUser, resetPassword, startPasswordReset } from './auth';

const tag = randomUUID().slice(0, 8);
const email = (name: string) => `${name}-${tag}@example.com`;
const PASSWORD = 'correct horse battery';

afterEach(async () => {
  await pool.query('DELETE FROM users WHERE email LIKE $1', [`%-${tag}@example.com`]);
});
afterAll(async () => {
  await pool.end();
});

const signUp = (name: string, role = 'player') =>
  registerUser({ email: email(name), password: PASSWORD, firstName: 'T', lastName: 'User', role });

describe('registerUser', () => {
  it('creates an unverified player with a hashed password and a verification token', async () => {
    const { user, verificationToken } = await signUp('player');
    expect(user).toMatchObject({ role: 'player', is_verified: false, is_approved: true });
    expect(verificationToken).toBeTruthy();
    const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [user.id]);
    expect(rows[0].password_hash).not.toContain(PASSWORD);
    expect(await bcrypt.compare(PASSWORD, rows[0].password_hash)).toBe(true);
  });

  it('makes coaches wait for admin approval', async () => {
    expect((await signUp('coach', 'coach')).user.is_approved).toBe(false);
  });

  it('never lets someone sign up as an admin', async () => {
    expect((await signUp('sneaky', 'super_admin')).user.role).toBe('player');
    expect((await signUp('sneaky2', 'admin')).user.role).toBe('player');
  });

  it('refuses a short password and a taken email, ignoring letter case', async () => {
    await expect(registerUser({ email: email('short'), password: 'abc', firstName: 'T', lastName: 'U', role: 'player' }))
      .rejects.toBeInstanceOf(AuthError);
    await signUp('dupe');
    await expect(registerUser({ email: email('DUPE'), password: PASSWORD, firstName: 'T', lastName: 'U', role: 'player' }))
      .rejects.toMatchObject({ status: 409 });
  });
});

describe('checkLogin', () => {
  const verified = async (name: string, role = 'player') => {
    const { user } = await signUp(name, role);
    await pool.query('UPDATE users SET is_verified = true WHERE id = $1', [user.id]);
    return user;
  };

  it('signs in a verified user with the right password, whatever the email letter case', async () => {
    const user = await verified('ok');
    const result = await checkLogin(email('OK'), PASSWORD);
    expect(result).toMatchObject({ ok: true, user: { id: user.id } });
  });

  it('gives the same answer for a wrong password and an unknown email', async () => {
    await verified('known');
    expect(await checkLogin(email('known'), 'wrong password')).toEqual({ ok: false, reason: 'invalid' });
    expect(await checkLogin(email('nobody'), PASSWORD)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('asks for email verification first', async () => {
    await signUp('unverified');
    expect(await checkLogin(email('unverified'), PASSWORD)).toEqual({ ok: false, reason: 'unverified' });
  });

  it('keeps unapproved coaches out until an admin approves them', async () => {
    const coach = await verified('coach', 'coach');
    expect(await checkLogin(email('coach'), PASSWORD)).toEqual({ ok: false, reason: 'pending_approval' });
    await pool.query('UPDATE users SET is_approved = true WHERE id = $1', [coach.id]);
    expect(await checkLogin(email('coach'), PASSWORD)).toMatchObject({ ok: true });
  });

  it('does not let a Google-only account sign in with a password', async () => {
    await pool.query(`INSERT INTO users (email, google_id, first_name, last_name, role, is_verified) VALUES ($1, $2, 'G', 'U', 'player', true)`, [email('google'), `g-${tag}`]);
    expect(await checkLogin(email('google'), PASSWORD)).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('email verification', () => {
  it('verifies once with the emailed token, and the token stops working', async () => {
    const { verificationToken } = await signUp('verify');
    expect(await verifyEmail(verificationToken)).toBe(true);
    expect(await verifyEmail(verificationToken)).toBe(false);
    expect((await checkLogin(email('verify'), PASSWORD)).ok).toBe(true);
  });
});

describe('password reset', () => {
  const verified = async (name: string) => {
    const { user } = await signUp(name);
    await pool.query('UPDATE users SET is_verified = true WHERE id = $1', [user.id]);
  };

  it('resets the password with the emailed token and the token works only once', async () => {
    await verified('reset');
    const token = await startPasswordReset(email('reset'));
    expect(token).toBeTruthy();
    expect(await resetPassword(token!, 'a brand new password')).toBe(true);
    expect((await checkLogin(email('reset'), 'a brand new password')).ok).toBe(true);
    expect((await checkLogin(email('reset'), PASSWORD)).ok).toBe(false);
    expect(await resetPassword(token!, 'another password here')).toBe(false);
  });

  it('gives nothing away for an email that is not registered', async () => {
    expect(await startPasswordReset(email('ghost'))).toBeNull();
  });

  it('rejects an expired token and a weak new password', async () => {
    await verified('expired');
    const token = (await startPasswordReset(email('expired')))!;
    await expect(resetPassword(token, 'short')).rejects.toBeInstanceOf(AuthError);
    await pool.query(`UPDATE users SET reset_token_expires = NOW() - INTERVAL '1 minute' WHERE reset_token = $1`, [token]);
    expect(await resetPassword(token, 'a long enough password')).toBe(false);
    expect((await checkLogin(email('expired'), PASSWORD)).ok).toBe(true);
  });
});
