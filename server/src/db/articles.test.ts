import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool } from './pool';
import { createTeamFixture, TeamFixture } from '../test/fixtures';
import { createArticle, deleteArticle, listManageableArticles, setArticlePublished, updateArticle } from './articles';

let fx: TeamFixture;
let author: { id: string; role: 'admin' };
let otherAdmin: { id: string; role: 'admin' };
let superAdmin: { id: string; role: 'super_admin' };
let coach: { id: string; role: 'coach' };

beforeAll(async () => {
  fx = await createTeamFixture();
  author = { id: (await fx.addUser({ role: 'admin' })).id, role: 'admin' };
  otherAdmin = { id: (await fx.addUser({ role: 'admin' })).id, role: 'admin' };
  superAdmin = { id: (await fx.addUser({ role: 'super_admin' })).id, role: 'super_admin' };
  coach = { id: (await fx.addUser({ role: 'coach' })).id, role: 'coach' };
});

afterAll(async () => {
  await pool.query('DELETE FROM articles WHERE author_id = $1', [author.id]);
  await fx.cleanup();
  await pool.end();
});

const make = () => createArticle(author.id, { title: 'Original', body: 'Body' });

describe('who can manage an article', () => {
  it('lets the author, any admin and a super admin edit it', async () => {
    const a = await make();
    for (const actor of [author, otherAdmin, superAdmin]) {
      expect(await updateArticle(actor, a.id, { title: `By ${actor.role}` })).toMatchObject({ title: `By ${actor.role}` });
    }
  });

  it('keeps everyone else out of edit, unpublish and delete', async () => {
    const a = await make();
    expect(await updateArticle(coach, a.id, { title: 'Hacked' })).toBe('forbidden');
    expect(await setArticlePublished(coach, a.id, false)).toBe('forbidden');
    expect(await deleteArticle(coach, a.id)).toBe('forbidden');
    const { rows } = await pool.query('SELECT title, status FROM articles WHERE id = $1', [a.id]);
    expect(rows[0]).toMatchObject({ title: 'Original', status: 'published' });
  });

  it('lets the author keep managing their own article after losing admin rights', async () => {
    const a = await make();
    expect(await deleteArticle({ id: author.id, role: 'coach' }, a.id)).toBe('deleted');
  });
});

describe('unpublish and delete', () => {
  it('unpublishes an article and publishes it again', async () => {
    const a = await make();
    expect(await setArticlePublished(author, a.id, false)).toMatchObject({ status: 'draft' });
    const hidden = await pool.query(`SELECT 1 FROM articles WHERE id = $1 AND status = 'published'`, [a.id]);
    expect(hidden.rows).toHaveLength(0);
    expect(await setArticlePublished(author, a.id, true)).toMatchObject({ status: 'published' });
  });

  it('deletes an article, then reports it as not found', async () => {
    const a = await make();
    expect(await deleteArticle(superAdmin, a.id)).toBe('deleted');
    expect(await deleteArticle(superAdmin, a.id)).toBe('not_found');
  });
});

describe('listManageableArticles', () => {
  it('shows admins every article including unpublished ones, and others only their own', async () => {
    const a = await make();
    await setArticlePublished(author, a.id, false);
    expect((await listManageableArticles(otherAdmin)).map((x) => x.id)).toContain(a.id);
    expect(await listManageableArticles(coach)).toEqual([]);
  });
});
