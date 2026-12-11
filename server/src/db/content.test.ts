import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { randomUUID } from 'crypto';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { AdminError, searchUsers } from './admin';
import { createArticle, updateArticle } from './articles';
import { addConference, createLeague } from './leagues';

let fx: TeamFixture;
let adminId: string;
const leagueIds: string[] = [];

beforeAll(async () => {
  fx = await createTeamFixture();
  adminId = (await fx.addUser({ role: 'admin' })).id;
});

afterAll(async () => {
  await pool.query('DELETE FROM articles WHERE author_id = $1', [adminId]);
  await pool.query('DELETE FROM leagues WHERE id = ANY($1)', [leagueIds]);
  await fx.cleanup();
  await pool.end();
});

describe('articles', () => {
  it('publishes an article', async () => {
    const a = await createArticle(adminId, { title: 'Opening day', body: 'Text', imageUrl: 'https://example.com/a.jpg' });
    expect(a.status).toBe('published');
  });

  it('rejects a blank title or body', async () => {
    await expect(createArticle(adminId, { title: '  ', body: 'x' })).rejects.toBeInstanceOf(AdminError);
    await expect(createArticle(adminId, { title: 'x', body: '' })).rejects.toBeInstanceOf(AdminError);
  });

  it('rejects an image address that is not http(s)', async () => {
    await expect(createArticle(adminId, { title: 'x', body: 'y', imageUrl: 'javascript:alert(1)' }))
      .rejects.toBeInstanceOf(AdminError);
  });

  it('can remove an image when editing, and returns null for a missing article', async () => {
    const a = await createArticle(adminId, { title: 'T', body: 'B', imageUrl: 'https://example.com/a.jpg' });
    const edited = await updateArticle(a.id, { imageUrl: '' });
    expect(edited?.image_url).toBeNull();
    expect(edited?.title).toBe('T');
    expect(await updateArticle(randomUUID(), { title: 'x' })).toBeNull();
    expect(await updateArticle('not-a-uuid', { title: 'x' })).toBeNull();
  });
});

describe('searchUsers', () => {
  it('finds non-admin users by name or email and leaves out admins', async () => {
    const tag = randomUUID().slice(0, 8);
    const coach = await fx.addUser({ role: 'coach', email: `${tag}-coach@example.com` });
    await fx.addUser({ role: 'admin', email: `${tag}-admin@example.com` });
    const found = await searchUsers(tag);
    expect(found.map((u) => u.id)).toEqual([coach.id]);
  });

  it('ignores searches shorter than two characters', async () => {
    expect(await searchUsers('a')).toEqual([]);
  });
});

describe('leagues', () => {
  it('creates a league and adds a conference to it', async () => {
    const league = await createLeague({ name: `Test ${randomUUID()}`, sport: 'boys_lacrosse', state: 'AZ' });
    leagueIds.push(league.id);
    const conf = await addConference(league.id, { name: 'North', level: 'varsity' });
    expect(conf?.name).toBe('North');
  });

  it('rejects an unknown sport or conference level', async () => {
    await expect(createLeague({ name: 'x', sport: 'chess', state: 'AZ' })).rejects.toBeInstanceOf(AdminError);
    await expect(addConference(fx.programId, { name: 'x', level: 'pro' })).rejects.toBeInstanceOf(AdminError);
  });

  it('returns null when the league does not exist', async () => {
    expect(await addConference(randomUUID(), { name: 'x', level: 'jv' })).toBeNull();
  });
});
