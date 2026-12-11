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

/** A message when the password is unusable, otherwise null. bcrypt only reads the first 72 bytes. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters';
  if (Buffer.byteLength(password) > 72) return 'Password must be 72 bytes or fewer';
  return null;
}

export interface GoogleProfile {
  googleId: string;
  email: string;
  firstName: string;
  lastName: string;
  emailVerified: boolean;
}

export interface SignedInUser { id: string; email: string; role: string; is_verified: boolean; [column: string]: unknown }

/**
 * Finds or creates the account for a Google sign-in.
 * If the email belongs to a password account nobody verified, Google proves the real owner, so the
 * password is wiped. Otherwise whoever registered the address first could keep signing in.
 */
export async function signInWithGoogle(profile: GoogleProfile): Promise<SignedInUser> {
  if (!profile.emailVerified) throw new Error('Google has not verified this email address');
  const found = await pool.query<SignedInUser>(
    'SELECT * FROM users WHERE google_id = $1 OR email = $2',
    [profile.googleId, profile.email]
  );
  let user = found.rows[0];
  if (user) {
    if (!user.google_id) {
      const updated = await pool.query<SignedInUser>(
        user.is_verified
          ? 'UPDATE users SET google_id = $1 WHERE id = $2 RETURNING *'
          : `UPDATE users SET google_id = $1, is_verified = true, password_hash = NULL,
               verification_token = NULL, reset_token = NULL, reset_token_expires = NULL
             WHERE id = $2 RETURNING *`,
        [profile.googleId, user.id]
      );
      user = updated.rows[0];
    }
  } else {
    const created = await pool.query<SignedInUser>(
      `INSERT INTO users (email, google_id, first_name, last_name, is_verified, role)
       VALUES ($1, $2, $3, $4, true, 'player') RETURNING *`,
      [profile.email, profile.googleId, profile.firstName, profile.lastName]
    );
    user = created.rows[0];
  }
  await linkPlayerRecords(user.id);
  return user;
}
