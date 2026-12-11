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

10. **Coach dashboard could not be used** because no team was ever selected. It now loads
    the coach's teams, and has an opponent picker and a working template download.
11. **Coaches could change other teams' data.** Games, stats, rosters and profile
    visibility are now limited to the coach's program.
12. **Roster upload** filed players under the calendar year, broke for admins, and could
    save a jersey number that crashed the public roster.
13. **Refreshing a protected page** sent a logged-in user to the login page.

Also added: a coach or admin must approve before a player's email is shown.
14. **Players could not create a recruitment profile.** The page now opens a form when none
    exists, and has commitment status fields.
15. **Highlight links accepted `javascript:` addresses**, which would run in a coach's
    browser. Only web addresses are accepted now.
16. **Admin recruiting banner** returned a server error for a bad period type and accepted
    a period that ended before it started. Both are rejected with a clear message now, and
    the dashboard shows server errors instead of silently doing nothing.
17. **"Promote to admin" could demote a super admin** and crashed on a malformed ID.
    Super admins are left alone and a bad ID returns not-found.

18. **Admin dashboard was missing screens.** Added Articles (publish), Leagues (add
    conferences; super admins also create leagues) and Promote Admin (super admin only).

19. **Coaches had no way to get a team.** Coaches now request a team and an admin approves it
    (creates the school, team and coach link together).
20. **Articles can be edited, unpublished and deleted** by their author, admins and super
    admins.

## Open: admin

- The approve-coach route returns a server error for a malformed user ID.
- Promote and league creation were covered by tests but not clicked as a super admin.
- Coaches are not emailed when a team request is approved or rejected.

## Open: public pages

- Player page: the school chip links to a program ID instead of a team, so it fails.
- Player page: the Recruitment Profile button shows to everyone; the spec says only when
  the coach has enabled it.
- A profile made public is only visible to logged-in users.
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
- Coaches cannot edit a completed game's stats, edit a single player, or remove a player
  from the roster in the dashboard.
- The stat grid does not enter scoring events or goals allowed.
- Either coach in a game can set the final score; there is no confirmation by the other.
- Seed data invents quarter-by-quarter scores and upcoming games; only final scores of
  completed games are real.

## Not yet checked

- Super admin login (the seeded account needs its password from an env var first). Admin
  coach approve/reject was not clicked because it emails the coach. For player: Request Public (sends email). For coach: adding a game and
  downloading the template in a browser.
- Clicks and interactions (tabs, dropdowns, forms). Public pages were checked by API
  calls and screenshots only.

## Local test accounts

Run `SEED_TEST_PASSWORD=<password> npm run db:seed:test-accounts --workspace=server` for
`test.admin@`, `test.coach@` and `test.player@example.com` (Brophy Prep). Rerun it after
`db:seed:arizona`, which removes the roster.
