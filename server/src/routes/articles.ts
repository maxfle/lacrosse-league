import { Router, Request, Response } from 'express';
import { pool } from '../db/pool';
import { requireAuth, requireRole } from '../middleware/auth';
import { AdminError } from '../db/admin';
import { createArticle, updateArticle } from '../db/articles';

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

// PATCH /api/articles/:articleId — admin edits article
articleRouter.patch('/:articleId', requireAuth, requireRole('admin', 'super_admin'), async (req: Request, res: Response) => {
  const { title, body, imageUrl } = req.body;
  try {
    const article = await updateArticle(req.params.articleId, { title, body, imageUrl });
    if (!article) return res.status(404).json({ error: 'Article not found' });
    return res.json(article);
  } catch (err) {
    if (err instanceof AdminError) return res.status(400).json({ error: err.message });
    console.error(err);
    return res.status(500).json({ error: 'Server error' });
  }
});
