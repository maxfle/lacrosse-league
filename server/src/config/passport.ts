import { PassportStatic } from 'passport';
import { Strategy as JwtStrategy, ExtractJwt } from 'passport-jwt';
import { Strategy as GoogleStrategy } from 'passport-google-oauth20';
import { pool } from '../db/pool';
import { signInWithGoogle } from '../db/users';

export function configurePassport(passport: PassportStatic) {
  // JWT strategy
  passport.use(
    new JwtStrategy(
      {
        jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
        secretOrKey: process.env.JWT_SECRET as string,
      },
      async (payload, done) => {
        try {
          const result = await pool.query('SELECT * FROM users WHERE id = $1', [payload.sub]);
          if (result.rows.length === 0) return done(null, false);
          return done(null, result.rows[0]);
        } catch (err) {
          return done(err, false);
        }
      }
    )
  );

  // Google OAuth strategy
  passport.use(
    new GoogleStrategy(
      {
        clientID: process.env.GOOGLE_CLIENT_ID as string,
        clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
        callbackURL: process.env.GOOGLE_CALLBACK_URL as string,
      },
      async (_accessToken, _refreshToken, profile, done) => {
        try {
          const email = profile.emails?.[0]?.value;
          if (!email) return done(new Error('No email from Google'), false);

          const user = await signInWithGoogle({
            googleId: profile.id,
            email,
            firstName: profile.name?.givenName || '',
            lastName: profile.name?.familyName || '',
            emailVerified: profile._json.email_verified !== false,
          });
          return done(null, user as unknown as Express.User);
        } catch (err) {
          return done(err, false);
        }
      }
    )
  );
}
