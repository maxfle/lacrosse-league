import { useEffect, useState } from 'react';
import { Box, Typography, Card, TextField, Button, Alert, Stack, List, ListItem, ListItemText } from '@mui/material';
import api from '../../api/axios';
import { errorMessage } from '../../api/errorMessage';

interface ArticleSummary { id: string; title: string; published_at: string }

export default function ArticlesManager() {
  const [articles, setArticles] = useState<ArticleSummary[]>([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get<ArticleSummary[]>('/articles').then((r) => setArticles(r.data)).catch(() => {});
  }, []);

  const publish = async () => {
    setMessage('');
    setError('');
    try {
      const res = await api.post<ArticleSummary>('/articles', { title, body, imageUrl });
      setArticles((prev) => [res.data, ...prev]);
      setTitle('');
      setBody('');
      setImageUrl('');
      setMessage('Published.');
    } catch (err) {
      setError(errorMessage(err, 'Could not publish the article. Try again.'));
    }
  };

  return (
    <Box>
      <Typography variant="h6" gutterBottom>Publish an Article</Typography>
      {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Card variant="outlined" sx={{ p: 2, mb: 3 }}>
        <Stack spacing={2}>
          <TextField label="Title" size="small" value={title} onChange={(e) => setTitle(e.target.value)} />
          <TextField label="Body" size="small" multiline minRows={5} value={body} onChange={(e) => setBody(e.target.value)} />
          <TextField label="Image address (optional)" size="small" value={imageUrl} onChange={(e) => setImageUrl(e.target.value)} />
          <Box><Button variant="contained" onClick={publish}>Publish</Button></Box>
        </Stack>
      </Card>
      <Typography variant="subtitle1" fontWeight={700}>Recent articles</Typography>
      {articles.length === 0
        ? <Typography variant="body2" color="text.secondary">No articles yet.</Typography>
        : (
          <List dense>
            {articles.map((a) => (
              <ListItem key={a.id} disableGutters>
                <ListItemText primary={a.title} secondary={new Date(a.published_at).toLocaleDateString()} />
              </ListItem>
            ))}
          </List>
        )}
    </Box>
  );
}
