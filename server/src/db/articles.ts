import { pool } from './pool';
import { AdminError, UUID, webAddress } from './admin';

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

/** Only fields that are provided change. An empty imageUrl removes the image. */
export async function updateArticle(id: string, input: ArticleInput): Promise<ArticleRow | null> {
  if (!UUID.test(id)) return null;
  if (input.title !== undefined && !input.title.trim()) throw new AdminError('The title cannot be blank');
  if (input.body !== undefined && !input.body.trim()) throw new AdminError('The body cannot be blank');
  const imageProvided = input.imageUrl !== undefined;
  const image = imageProvided ? webAddress(input.imageUrl, 'The image address') : null;
  const result = await pool.query<ArticleRow>(
    `UPDATE articles SET
       title = COALESCE($2, title),
       body = COALESCE($3, body),
       image_url = CASE WHEN $4 THEN $5 ELSE image_url END,
       updated_at = NOW()
     WHERE id = $1 RETURNING *`,
    [id, input.title?.trim() ?? null, input.body?.trim() ?? null, imageProvided, image]
  );
  return result.rows[0] ?? null;
}
