import { pool } from './pool';
import { AdminError, UUID, webAddress } from './admin';
import { Actor, isAdmin } from './permissions';

export interface ArticleInput { title?: string; body?: string; imageUrl?: string }

export interface ArticleRow {
  id: string; title: string; body: string; image_url: string | null; status: string; published_at: string;
}

export async function createArticle(authorId: string, input: ArticleInput): Promise<ArticleRow> {
  const title = (input.title ?? '').trim();
  const body = (input.body ?? '').trim();
  if (!title || !body) throw new AdminError('An article needs a title and a body');
  const image = webAddress(input.imageUrl, 'The image address');
  const result = await pool.query<ArticleRow>(
    `INSERT INTO articles (author_id, title, body, image_url, status, published_at)
     VALUES ($1, $2, $3, $4, 'published', NOW()) RETURNING *`,
    [authorId, title, body, image]
  );
  return result.rows[0];
}

export type Denied = 'not_found' | 'forbidden';

/** Admins manage any article; anyone else only the ones they wrote. */
async function findManageable(actor: Actor, id: string): Promise<Denied | null> {
  if (!UUID.test(id)) return 'not_found';
  const found = await pool.query<{ author_id: string }>('SELECT author_id FROM articles WHERE id = $1', [id]);
  if (found.rows.length === 0) return 'not_found';
  return isAdmin(actor) || found.rows[0].author_id === actor.id ? null : 'forbidden';
}

/** Only fields that are provided change. An empty imageUrl removes the image. */
export async function updateArticle(actor: Actor, id: string, input: ArticleInput): Promise<ArticleRow | Denied> {
  if (input.title !== undefined && !input.title.trim()) throw new AdminError('The title cannot be blank');
  if (input.body !== undefined && !input.body.trim()) throw new AdminError('The body cannot be blank');
  const imageProvided = input.imageUrl !== undefined;
  const image = imageProvided ? webAddress(input.imageUrl, 'The image address') : null;
  const denied = await findManageable(actor, id);
  if (denied) return denied;
  const result = await pool.query<ArticleRow>(
    `UPDATE articles SET
       title = COALESCE($2, title),
       body = COALESCE($3, body),
       image_url = CASE WHEN $4 THEN $5 ELSE image_url END,
       updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [id, input.title?.trim() ?? null, input.body?.trim() ?? null, imageProvided, image]
  );
  return result.rows[0];
}

/** Unpublishing keeps the article as a draft so it can come back later. */
export async function setArticlePublished(actor: Actor, id: string, published: boolean): Promise<ArticleRow | Denied> {
  const denied = await findManageable(actor, id);
  if (denied) return denied;
  const result = await pool.query<ArticleRow>(
    `UPDATE articles SET status = $2,
       published_at = CASE WHEN $3 THEN NOW() ELSE published_at END, updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [id, published ? 'published' : 'draft', published]
  );
  return result.rows[0];
}

export async function deleteArticle(actor: Actor, id: string): Promise<'deleted' | Denied> {
  const denied = await findManageable(actor, id);
  if (denied) return denied;
  await pool.query('DELETE FROM articles WHERE id = $1', [id]);
  return 'deleted';
}

export type ManageableArticle = ArticleRow & { author_name: string };

export async function listManageableArticles(actor: Actor): Promise<ManageableArticle[]> {
  const result = await pool.query<ManageableArticle>(
    `SELECT a.id, a.title, a.body, a.image_url, a.status, a.published_at,
        u.first_name || ' ' || u.last_name AS author_name
       FROM articles a JOIN users u ON u.id = a.author_id
       WHERE $1 OR a.author_id = $2
       ORDER BY a.created_at DESC LIMIT 100`,
    [isAdmin(actor), actor.id]
  );
  return result.rows;
}
