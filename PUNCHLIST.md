# Punch List

Issues found while running v1 end to end. Each fix is a separate commit.

## Fixed

1. **Standings endpoint 500s on any valid request.** `GET /api/standings` used the output
   alias `conf_wins` inside a `CASE` expression in `ORDER BY`. Postgres only resolves an
   output-column name there when it stands alone. Fixed by sorting in an outer query.
2. **All Arizona teams were in one conference.** The seed now creates Upper (11 teams)
   and Lower (6 teams) and marks cross-conference games as non-conference.
3. **Standings would go blank each January.** They defaulted to the calendar year; they
   now default to the latest season with completed games.

## Open: high priority

- **Player emails are public.** `GET /api/teams/:teamId/roster` returns `pl.*`, including
  `invite_email` and `user_id`, without login. These are minors' addresses.
- **Player pages say "Player not found".** `GET /api/players/:id/stats` selects
  `g.season_year`, which is a column on `teams`, not `games`, and returns 500.
- **Email verification and password reset are dead ends.** Emails and the login page link
  to `/verify-email`, `/reset-password` and `/forgot-password`, but the client has no such
  routes, so they redirect home. New accounts can't be verified through the site.
- **Player signup never links to the roster.** Nothing sets `players.user_id`.

## Open: public pages

- Standings show several empty tables: the placeholder "County Lacrosse League" (MD) from
  `seed.ts` was inserted twice. This also duplicates the welcome article.
- Site name and footer say "County Lacrosse League", not Arizona.
- Home tickers filter by Varsity/JV; spec says Upper (default)/Lower/JV.
- Ticker windows are 21 days back and 30 ahead; spec says 7 and 7. Recent Results is
  empty in the off-season either way.
- AZ Rankings shows "No data" (the laxnumbers proxy returns `[]`; cause not checked).
- Team page: Stat Leaders box is empty with no message, no standings sidebar, and the
  History tab is a placeholder.
- Game page: left half of the score header is blank; box score tables are empty (no stats
  seeded yet).

## Open: other

- Roster CSV upload files players under the calendar year, not the team's season. For an
  admin upload, `programId` is undefined. (Found by reading the code, not yet run.)
- Seed data invents quarter-by-quarter scores and upcoming games; only final scores of
  completed games are real.

## Not yet checked

- Logged-in flows for player, coach, admin and super admin.
- Clicks and interactions (tabs, dropdowns, forms). Public pages were checked by API
  calls and screenshots only.

## Local test accounts

Run `SEED_TEST_PASSWORD=<password> npm run db:seed:test-accounts --workspace=server` for
`test.admin@`, `test.coach@` and `test.player@example.com` (Brophy Prep). Rerun it after
`db:seed:arizona`, which removes the roster.
