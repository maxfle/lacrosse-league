import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { pool } from './pool';
import { passwordProblem } from './users';

export class AuthError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export interface AccountUser {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  role: 'super_admin' | 'admin' | 'coach' | 'player';
  is_verified: boolean;
  is_approved: boolean;
}

const normalize = (email: string) => email.trim().toLowerCase();

export interface SignupInput { email: string; password: string; firstName: string; lastName: string; role?: string }

/** Anyone can sign up as a player or a coach; admin roles are only ever granted by an admin. */
export async function registerUser(input: SignupInput): Promise<{ user: AccountUser; verificationToken: string }> {
  const problem = passwordProblem(input.password);
  if (problem) throw new AuthError(problem);
  const email = normalize(input.email);
  const taken = await pool.query('SELECT 1 FROM users WHERE lower(email) = $1', [email]);
  if (taken.rows.length > 0) throw new AuthError('Email already registered', 409);

  const role = input.role === 'coach' ? 'coach' : 'player';
  const verificationToken = uuidv4();
  const result = await pool.query<AccountUser>(
    `INSERT INTO users (email, password_hash, first_name, last_name, role, is_approved, verification_token)
     VALUES ($1, $2, $3, $4, $5, $6, $7)
     RETURNING id, email, first_name, last_name, role, is_verified, is_approved`,
    [email, await bcrypt.hash(input.password, 12), input.firstName, input.lastName, role, role !== 'coach', verificationToken]
  );
  return { user: result.rows[0], verificationToken };
}

export type LoginResult =
  | { ok: true; user: AccountUser }
  | { ok: false; reason: 'invalid' | 'unverified' | 'pending_approval' };

/** A wrong password and an unknown email give the same answer so accounts cannot be probed. */
export async function checkLogin(email: string, password: string): Promise<LoginResult> {
  const result = await pool.query<AccountUser & { password_hash: string | null }>(
    'SELECT * FROM users WHERE lower(email) = $1',
    [normalize(email)]
  );
  const user = result.rows[0];
  if (!user || !user.password_hash || !(await bcrypt.compare(password, user.password_hash))) {
    return { ok: false, reason: 'invalid' };
  }
  if (!user.is_verified) return { ok: false, reason: 'unverified' };
  if (user.role === 'coach' && !user.is_approved) return { ok: false, reason: 'pending_approval' };
  return { ok: true, user };
}

/** Returns the reset token to email, or null if no such account (the caller must not reveal which). */
export async function startPasswordReset(email: string): Promise<string | null> {
  const token = uuidv4();
  const result = await pool.query(
    `UPDATE users SET reset_token = $1, reset_token_expires = NOW() + INTERVAL '1 hour'
     WHERE lower(email) = $2 RETURNING id`,
    [token, normalize(email)]
  );
  return result.rows.length > 0 ? token : null;
}

export async function resetPassword(token: string, newPassword: string): Promise<boolean> {
  const problem = passwordProblem(newPassword);
  if (problem) throw new AuthError(problem);
  const result = await pool.query(
    `UPDATE users SET password_hash = $2, reset_token = NULL, reset_token_expires = NULL
     WHERE reset_token = $1 AND reset_token_expires > NOW() RETURNING id`,
    [token, await bcrypt.hash(newPassword, 12)]
  );
  return result.rows.length > 0;
}
