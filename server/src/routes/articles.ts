import { Router, Request, Response } from 'express';
import { pool } from '../db/pool';
import { requireAuth, requireRole } from '../middleware/auth';
import { AdminError } from '../db/admin';
import { createArticle, deleteArticle, listManageableArticles, setArticlePublished, updateArticle } from '../db/articles';

export const articleRouter = Router();

// GET /api/articles — published articles for front page slider
articleRouter.get('/', async (_req: Request, res: Response) => {
  try {
    const result = await pool.query(
      `SELECT a.id, a.title, a.image_url, a.published_at,
        u.first_name || ' ' || u.last_name AS author_name
       FROM articles a
       JOIN users u ON u.id = a.author_id
       WHERE a.status = 'published'
       ORDER BY a.published_at DESC
       LIMIT 10`
    );
    return res.json(result.rows);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/articles/manage/list — every article the caller may edit, drafts included
articleRouter.get('/manage/list', requireAuth, requireRole('admin', 'super_admin', 'coach'), async (req: Request, res: Response) => {
  try {
    return res.json(await listManageableArticles(req.user!));
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/articles/:articleId
articleRouter.get('/:articleId', async (req: Request, res: Response) => {
  const { articleId } = req.params;
  try {
    const result = await pool.query(
      `SELECT a.*, u.first_name || ' ' || u.last_name AS author_name
       FROM articles a JOIN users u ON u.id = a.author_id
       WHERE a.id = $1 AND a.status = 'published'`,
      [articleId]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: 'Article not found' });
    return res.json(result.rows[0]);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/articles — admin publishes article
articleRouter.post('/', requireAuth, requireRole('admin', 'super_admin'), async (req: Request, res: Response) => {
  const { title, body, imageUrl } = req.body;
  try {
    return res.status(201).json(await createArticle(req.user!.id, { title, body, imageUrl }));
  } catch (err) {
    if (err instanceof AdminError) return res.status(400).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

const DENIED = { not_found: [404, 'Article not found'], forbidden: [403, 'Forbidden'] } as const;

// PATCH /api/articles/:articleId — the author, an admin or a super admin edits
articleRouter.patch('/:articleId', requireAuth, async (req: Request, res: Response) => {
  const { title, body, imageUrl } = req.body;
  try {
    const article = await updateArticle(req.user!, req.params.articleId, { title, body, imageUrl });
    if (typeof article === 'string') return res.status(DENIED[article][0]).json({ error: DENIED[article][1] });
    return res.json(article);
  } catch (err) {
    if (err instanceof AdminError) return res.status(400).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/articles/:articleId/published — { published: boolean } unpublishes or republishes
articleRouter.post('/:articleId/published', requireAuth, async (req: Request, res: Response) => {
  if (typeof req.body.published !== 'boolean') return res.status(400).json({ error: 'published (true or false) required' });
  try {
    const article = await setArticlePublished(req.user!, req.params.articleId, req.body.published);
    if (typeof article === 'string') return res.status(DENIED[article][0]).json({ error: DENIED[article][1] });
    return res.json(article);
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});

// DELETE /api/articles/:articleId
articleRouter.delete('/:articleId', requireAuth, async (req: Request, res: Response) => {
  try {
    const result = await deleteArticle(req.user!, req.params.articleId);
    if (result !== 'deleted') return res.status(DENIED[result][0]).json({ error: DENIED[result][1] });
    return res.status(204).end();
  } catch (err) {
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});
