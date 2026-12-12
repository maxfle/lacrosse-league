# Lacrosse League Website

Full-stack stats and league site for high school lacrosse, starting with Arizona boys
lacrosse. The full product spec is in `PROJECT_SPEC.md`; read it before working on features.

## Goal
This is a portfolio project. The goal is to take v1 from scaffolded to tested, deployed,
and documented. Max needs to understand and be able to explain every change, so:

- Explain non-obvious changes in plain terms as you make them.
- Keep commits small and focused, with clear messages. The commit history is part of the
  portfolio and should show real iterative work.
- Ask before adding major dependencies or restructuring the app.
- Don't start post-launch features from the spec's roadmap until the plan below is done.

## Stack
- Client: React 18, TypeScript, MUI v5 (+ MUI X Data Grid), React Router 6, Zustand,
  Axios, Vite. Runs on port 3000 and proxies /api to 4000.
- Server: Express, TypeScript, PostgreSQL (pg), Passport (JWT + Google OAuth),
  Nodemailer, Multer + csv-parse for roster CSV import. Runs on port 4000.
- npm workspaces: `client` and `server`.

## Commands
- `npm install` at the root installs both workspaces
- `npm run dev` runs server and client together
- `npm run db:migrate --workspace=server` applies `server/src/db/schema.sql`
- `npm run db:seed --workspace=server` seeds a super admin (from SUPER_ADMIN_EMAIL and
  SUPER_ADMIN_PASSWORD) and starter articles
- Arizona game data: `npm run db:seed:arizona --workspace=server`; `db:seed:test-accounts` adds
  fake local logins (needs SEED_TEST_PASSWORD)

## Environment
Server config lives in `server/.env`. Never commit it. Required: DATABASE_URL, JWT_SECRET,
JWT_EXPIRES_IN, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_CALLBACK_URL, SMTP_HOST,
SMTP_PORT, SMTP_USER, SMTP_PASS, EMAIL_FROM, CLIENT_URL, PORT, NODE_ENV.
The client uses no env vars.

## Current state (Dec 2026)
v1 was scaffolded with Claude Code in May 2026, then run, punch-listed, fixed and tested (see
`PUNCHLIST.md`). It has server tests (Vitest + Supertest, real Postgres), client tests (Vitest +
React Testing Library) and GitHub Actions CI. It is not deployed yet and has no README.

## Testing
- Server tests run against the database in `DATABASE_URL` using throwaway fixtures
  (`server/src/test/fixtures.ts`); they must also pass on an empty, migrated database, as in CI.
- Business rules live in `server/src/db/*.ts` and are unit tested; `routes/access.test.ts` checks
  which role each URL requires. Add new protected routes to its table.
- `server/src/app.ts` builds the Express app; `server/src/server.ts` starts listening.

## Known issues / before deploy
- `seed.ts` needs SUPER_ADMIN_EMAIL and SUPER_ADMIN_PASSWORD set (done in code; set real values
  on Railway).
- Team pages link to LaxNumbers' season ratings page, not each team's own page.

## Plan, in order
1. **Run it and write a punch list.** Local Postgres (Docker is fine), `server/.env`,
   migrate, seed, `npm run dev`. Click through every page as each role (super admin,
   admin, coach, player). Record what's broken in `PUNCHLIST.md` and fix items as
   separate commits.
2. **Server tests.** Vitest + Supertest against a separate test database
   (DATABASE_URL_TEST). Start with standings (conference record only, sorted by win
   percentage, JV separate), role permissions on protected routes, CSV roster import,
   and auth flows.
3. **Client tests.** Vitest + React Testing Library + jsdom. Start with ProtectedRoute's
   role logic and the standings page.
4. **CI.** A GitHub Actions workflow that installs, type-checks, and runs both test
   suites on every push and pull request.
5. **Deploy to Railway.** Postgres, server, and client services; env vars; production
   Google OAuth redirect URI; CLIENT_URL for CORS. Before going public, check
   laxnumbers.com's terms for the proxy and the seeded game data.
6. **README.** What it is, live link, screenshots, stack, how to run and test it locally,
   and a short honest section on how it was built: scaffolded with Claude Code, then
   reviewed, tested, fixed, and deployed by Max.

## Conventions
- No `any` in new TypeScript code.
- Write a test alongside every bug fix.
- Never commit secrets, `.env` files, or real personal data. Seed data uses public school
  names and game results only. Keep it that way.
