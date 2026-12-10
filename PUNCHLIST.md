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

4. **Player emails were public** on the team roster. Private fields are no longer
   returned, and a player can opt in to showing their email.
5. **Player pages said "Player not found"** because the stats query selected a column
   that `games` does not have.
6. **Email verification and password reset links went nowhere.** Added the pages.
7. **Player signup never linked to the roster.** Linked once the email is verified.
8. **Placeholder Maryland league** removed, along with its duplicate tables and article.
9. **Migration failed when run twice.**

## Open: high priority

- **Coach dashboard cannot be used.** No team is ever selected (`selectedTeam` is never
  set), so roster upload and scheduling do nothing. (Found by reading the code.)
- **Any coach can change any team's data:** profile visibility and game stats are not
  checked against the coach's program.
- **Players cannot create a recruitment profile.** The page shows "not found" when none
  exists yet, so there is no way to start one.

## Open: public pages

- Player page: the school chip links to a program ID instead of a team, so it fails.
- Home tickers filter by Varsity/JV; spec says Upper (default)/Lower/JV.
- Ticker windows are 21 days back and 30 ahead; spec says 7 and 7. Recent Results is
  empty in the off-season either way.
- AZ Rankings shows "No data" (the laxnumbers proxy returns `[]`; cause not checked).
- Team page: Stat Leaders box is empty with no message, no standings sidebar, and the
  History tab is a placeholder.
- Game page: left half of the score header is blank; box score tables are empty (no stats
  seeded yet).

## Open: other

- Google sign-in attaches to an existing unverified account with the same email, so
  whoever registered it first keeps a working password. Review before deploying.
- The server does not enforce a minimum password length.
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
