import { useEffect, useState } from 'react';
import {
  Box, Typography, Card, TextField, Button, Alert, Stack, Chip, List, ListItem, ListItemText,
} from '@mui/material';
import api from '../../api/axios';
import { errorMessage } from '../../api/errorMessage';

interface Article {
  id: string; title: string; body: string; image_url: string | null;
  status: string; published_at: string; author_name?: string;
}

export default function ArticlesManager() {
  const [articles, setArticles] = useState<Article[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get<Article[]>('/articles/manage/list').then((r) => setArticles(r.data)).catch(() => {});
  }, []);

  const clearForm = () => {
    setEditingId(null);
    setTitle('');
    setBody('');
    setImageUrl('');
  };

  // Runs an action, shows the server's message if it fails.
  const attempt = async (action: () => Promise<void>, success: string, failure: string) => {
    setMessage('');
    setError('');
    try {
      await action();
      setMessage(success);
    } catch (err) {
      setError(errorMessage(err, failure));
    }
  };

  const replace = (updated: Article) =>
    setArticles((prev) => prev.map((a) => (a.id === updated.id ? { ...a, ...updated } : a)));

  const submit = () =>
    attempt(async () => {
      if (editingId) {
        const res = await api.patch<Article>(`/articles/${editingId}`, { title, body, imageUrl });
        replace(res.data);
      } else {
        const res = await api.post<Article>('/articles', { title, body, imageUrl });
        setArticles((prev) => [res.data, ...prev]);
      }
      clearForm();
    }, editingId ? 'Saved.' : 'Published.', 'Could not save the article. Try again.');

  const startEdit = (a: Article) => {
    setEditingId(a.id);
    setTitle(a.title);
    setBody(a.body);
    setImageUrl(a.image_url ?? '');
  };

  const setPublished = (a: Article, published: boolean) =>
    attempt(async () => {
      const res = await api.post<Article>(`/articles/${a.id}/published`, { published });
      replace(res.data);
    }, published ? 'Published.' : 'Unpublished. It is hidden from the site but not deleted.', 'Could not update the article.');

  const remove = (a: Article) => {
    if (!window.confirm(`Delete "${a.title}" permanently?`)) return;
    return attempt(async () => {
      await api.delete(`/articles/${a.id}`);
      setArticles((prev) => prev.filter((x) => x.id !== a.id));
      if (editingId === a.id) clearForm();
    }, 'Deleted.', 'Could not delete the article.');
  };

  return (
    <Box>
      <Typography variant="h6" gutterBottom>{editingId ? 'Edit Article' : 'Publish an Article'}</Typography>
      {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Card variant="outlined" sx={{ p: 2, mb: 3 }}>
        <Stack spacing={2}>
          <TextField label="Title" size="small" value={title} onChange={(e) => setTitle(e.target.value)} />
          <TextField label="Body" size="small" multiline minRows={5} value={body} onChange={(e) => setBody(e.target.value)} />
          <TextField label="Image address (optional)" size="small" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
          <Stack direction="row" spacing={1}>
            <Button variant="contained" onClick={submit}>{editingId ? 'Save changes' : 'Publish'}</Button>
            {editingId && <Button onClick={clearForm}>Cancel</Button>}
          </Stack>
        </Stack>
      </Card>
      <Typography variant="subtitle1" fontWeight={700}>Articles</Typography>
      {articles.length === 0
        ? <Typography variant="body2" color="text.secondary">No articles yet.</Typography>
        : (
          <List dense>
            {articles.map((a) => (
              <ListItem key={a.id} disableGutters divider sx={{ gap: 1, flexWrap: 'wrap' }}>
                <ListItemText
                  sx={{ flex: '1 1 260px' }}
                  primary={<>{a.title} {a.status !== 'published' && <Chip size="small" label="Unpublished" sx={{ ml: 1 }} />}</>}
                  secondary={`${a.author_name ?? ''} ${a.published_at ? new Date(a.published_at).toLocaleDateString() : ''}`.trim()}
                />
                <Button size="small" onClick={() => startEdit(a)}>Edit</Button>
                {a.status === 'published'
                  ? <Button size="small" onClick={() => setPublished(a, false)}>Unpublish</Button>
                  : <Button size="small" onClick={() => setPublished(a, true)}>Publish</Button>}
                <Button size="small" color="error" onClick={() => remove(a)}>Delete</Button>
              </ListItem>
            ))}
          </List>
        )}
    </Box>
  );
}
