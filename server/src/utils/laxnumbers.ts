const DIVISION = /^\d{1,8}$/;
const YEAR = /^\d{4}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Upstream URLs are only built from values that match a strict pattern, so a request can't change the path or query. */
export function scoreboardUrl(divId: unknown, date: unknown): string | null {
  if (typeof divId !== 'string' || typeof date !== 'string') return null;
  if (!DIVISION.test(divId) || !DATE.test(date)) return null;
  return `https://laxnumbers.com/services/scoreboard/${divId}/${date}`;
}

export function ratingsUrl(year: unknown, division: unknown): string | null {
  if (typeof year !== 'string' || typeof division !== 'string') return null;
  if (!YEAR.test(year) || !DIVISION.test(division)) return null;
  return `https://laxnumbers.com/ratings/service?y=${year}&v=${division}`;
}
