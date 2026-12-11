import { Router, Request, Response } from 'express';
import passport from 'passport';
import { pool } from '../db/pool';
import { signToken } from '../utils/jwt';
import { verifyEmail } from '../db/users';
import { AuthError, checkLogin, registerUser, resetPassword, startPasswordReset } from '../db/auth';
import {
  sendVerificationEmail,
  sendPasswordResetEmail,
  sendCoachApprovalNotification,
} from '../utils/email';

export const authRouter = Router();

// POST /api/auth/signup
authRouter.post('/signup', async (req: Request, res: Response) => {
  const { email, password, firstName, lastName, role } = req.body;
  if (!email || !password || !firstName || !lastName) {
    return res.status(400).json({ error: 'All fields required' });
  }

  try {
    const { user, verificationToken } = await registerUser({ email, password, firstName, lastName, role });
    await sendVerificationEmail(user.email, verificationToken);

    if (user.role === 'coach') {
      const admins = await pool.query(`SELECT email FROM users WHERE role IN ('admin', 'super_admin')`);
      for (const admin of admins.rows) {
        await sendCoachApprovalNotification(admin.email, `${firstName} ${lastName}`);
      }
    }

    return res.status(201).json({ message: 'Account created. Please verify your email.' });
  } catch (err) {
    if (err instanceof AuthError) return res.status(err.status).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/login
authRouter.post('/login', async (req: Request, res: Response) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password required' });
  }

  try {
    const result = await checkLogin(String(email), String(password));
    if (!result.ok) {
      const failures = {
        invalid: [401, 'Invalid credentials'],
        unverified: [403, 'Please verify your email first'],
        pending_approval: [403, 'Account pending admin approval'],
      } as const;
      const [status, error] = failures[result.reason];
      return res.status(status).json({ error });
    }
    const { user } = result;
    return res.json({
      token: signToken(user.id),
      user: { id: user.id, email: user.email, firstName: user.first_name, lastName: user.last_name, role: user.role },
    });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/auth/verify-email?token=xxx
authRouter.get('/verify-email', async (req: Request, res: Response) => {
  const { token } = req.query;
  if (!token) return res.status(400).json({ error: 'Token required' });

  try {
    if (!(await verifyEmail(String(token)))) {
      return res.status(400).json({ error: 'Invalid or expired token' });
    }
    return res.json({ message: 'Email verified successfully' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/forgot-password
authRouter.post('/forgot-password', async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email) return res.status(400).json({ error: 'Email required' });

  try {
    const token = await startPasswordReset(String(email));
    if (token) await sendPasswordResetEmail(String(email), token);
    // The same answer either way, so the form cannot be used to find out who has an account.
    return res.json({ message: 'If that email exists, a reset link has been sent.' });
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/reset-password
authRouter.post('/reset-password', async (req: Request, res: Response) => {
  const { token, password } = req.body;
  if (!token || !password) return res.status(400).json({ error: 'Token and password required' });

  try {
    if (!(await resetPassword(String(token), String(password)))) {
      return res.status(400).json({ error: 'Invalid or expired token' });
    }
    return res.json({ message: 'Password reset successfully' });
  } catch (err) {
    if (err instanceof AuthError) return res.status(err.status).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/auth/google
authRouter.get('/google', passport.authenticate('google', { scope: ['profile', 'email'], session: false }));

// GET /api/auth/google/callback
authRouter.get(
  '/google/callback',
  passport.authenticate('google', { session: false, failureRedirect: '/login' }),
  (req: Request, res: Response) => {
    const user = req.user!;
    const token = signToken(user.id);
    res.redirect(`${process.env.CLIENT_URL}/auth/callback?token=${token}`);
  }
);

// GET /api/auth/me
authRouter.get('/me', passport.authenticate('jwt', { session: false }), (req: Request, res: Response) => {
  const user = req.user!;
  return res.json({
    id: user.id,
    email: user.email,
    firstName: user.first_name,
    lastName: user.last_name,
    role: user.role,
  });
});
