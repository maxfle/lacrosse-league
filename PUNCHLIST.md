# Punch List

Issues found while running v1 end to end, in the order found. Each fix is a separate commit.

## Fixed

1. **Standings endpoint 500s on any valid request.** `GET /api/standings` queried the
   output alias `conf_wins` inside a `CASE` expression in `ORDER BY`. Postgres only
   resolves a bare output-column name in `ORDER BY`, not one nested inside a larger
   expression, so it looked for an actual `conf_wins` column and failed with
   `column "conf_wins" does not exist`. Fixed by wrapping the query as a subquery and
   ordering the outer query by its real output columns. Extracted the query into
   `server/src/db/standings.ts` (`getStandings`) so it's unit-testable, with a Vitest
   test in `standings.test.ts` run against the dev DB.

## Open

- `players` table is empty in the seeded data — roster-dependent pages (team roster,
  player profiles, stat entry) haven't been exercised yet.
