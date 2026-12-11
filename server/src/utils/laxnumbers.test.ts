import { describe, expect, it } from 'vitest';
import { ratingsUrl, scoreboardUrl } from './laxnumbers';

describe('scoreboardUrl', () => {
  it('builds the upstream URL from a division id and a date', () => {
    expect(scoreboardUrl('3013', '2026-04-10')).toBe('https://laxnumbers.com/services/scoreboard/3013/2026-04-10');
  });

  it('rejects anything that could change the upstream path', () => {
    expect(scoreboardUrl('../../admin', '2026-04-10')).toBeNull();
    expect(scoreboardUrl('3013', '2026-04-10/../x')).toBeNull();
    expect(scoreboardUrl('3013%2f..', '2026-04-10')).toBeNull();
    expect(scoreboardUrl('3013', 'tomorrow')).toBeNull();
  });
});

describe('ratingsUrl', () => {
  it('builds the upstream URL from a year and a division id', () => {
    expect(ratingsUrl('2026', '3013')).toBe('https://laxnumbers.com/ratings/service?y=2026&v=3013');
  });

  it('rejects extra query parameters and non-numbers', () => {
    expect(ratingsUrl('2026&x=1', '3013')).toBeNull();
    expect(ratingsUrl('2026', '3013#')).toBeNull();
    expect(ratingsUrl(undefined, '3013')).toBeNull();
    expect(ratingsUrl(['2026', '2027'], '3013')).toBeNull();
  });
});
