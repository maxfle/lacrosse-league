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

21. **Google sign-in attached to unverified accounts**, so whoever registered an email first kept a
    working password. Google now takes over such an account and wipes the password. The server
    also enforces the 8-character password minimum, and approving a coach with a malformed ID
    no longer crashes.
22. **laxnumbers proxy** pasted request values into the upstream URL. They are validated now.
    AZ Rankings showed "No data" because laxnumbers.com serves a bot-check page to this
    server; the proxy now returns 502 and the page says rankings are unavailable.
23. **Player page**: the school chip linked a program ID to a team page (now the current team),
    and the Recruitment Profile button showed to everyone (now only for a public profile, the
    player or their coach).
24. **Home tickers** now use Upper (default) / Lower / JV with 7-day windows, as in the spec.
25. **Team page** has a standings sidebar, a Stat Leaders empty message, and a History tab
    listing each season with its record.
26. **Game page** shows the final score as a headline, explains empty box scores, and hides the
    quarter columns when only a final score is known.
27. **Seed data** no longer invents quarter scores; upcoming demo games need SEED_DEMO_GAMES=1.
    Re-run the Arizona seed to refresh an existing local database.
28. **Coaches can edit and remove players** and **reopen a finished game's saved stats** to
    correct them (before, the grid started from zeros and would have wiped coach-only stats).
    The grid also has a Goals Allowed column.

## Open

- **Scoring events** (who scored, who assisted, which quarter) cannot be entered; the game
  page's Scoring Summary stays empty. Needs a per-goal entry screen.
- **Final score ownership:** either coach in a game can set the score. Needs a rule, for
  example the home team's coach reports the score and the visitor enters only their own
  players' stats.
- A public recruitment profile is only visible to logged-in users. Decide whether college
  coaches should be able to see it without an account.
- Coaches are not emailed when a team request is approved or rejected.
- Promote and league creation were covered by tests but not clicked as a super admin.
- The seeded super admin password still needs to come from an env var before deploy.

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
