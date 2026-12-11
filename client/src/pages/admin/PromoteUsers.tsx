import { useState } from 'react';
import { Box, Typography, TextField, Button, Alert, Stack, Table, TableBody, TableCell, TableRow, Paper, TableContainer } from '@mui/material';
import api from '../../api/axios';
import { errorMessage } from '../../api/errorMessage';

interface FoundUser { id: string; email: string; first_name: string; last_name: string; role: string }

export default function PromoteUsers() {
  const [query, setQuery] = useState('');
  const [users, setUsers] = useState<FoundUser[]>([]);
  const [searched, setSearched] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const search = async () => {
    setError('');
    try {
      const res = await api.get<FoundUser[]>('/admin/users', { params: { q: query } });
      setUsers(res.data);
      setSearched(true);
    } catch (err) {
      setError(errorMessage(err, 'Search failed. Try again.'));
    }
  };

  const promote = async (user: FoundUser) => {
    setMessage('');
    setError('');
    try {
      await api.post('/admin/promote', { userId: user.id });
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      setMessage(`${user.first_name} ${user.last_name} is now an admin.`);
    } catch (err) {
      setError(errorMessage(err, 'Could not promote this user. Try again.'));
    }
  };

  return (
    <Box>
      <Typography variant="h6" gutterBottom>Promote a User to Admin</Typography>
      {message && <Alert severity="success" sx={{ mb: 2 }}>{message}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Stack direction="row" spacing={2} mb={2}>
        <TextField label="Search by name or email" size="small" value={query} onChange={(e) => setQuery(e.target.value)} sx={{ minWidth: 320 }} />
        <Button variant="outlined" onClick={search}>Search</Button>
      </Stack>
      {searched && users.length === 0 && (
        <Typography variant="body2" color="text.secondary">No matching users. Enter at least two characters; admins are not listed.</Typography>
      )}
      {users.length > 0 && (
        <TableContainer component={Paper} variant="outlined">
          <Table size="small">
            <TableBody>
              {users.map((u) => (
                <TableRow key={u.id}>
                  <TableCell>{u.first_name} {u.last_name}</TableCell>
                  <TableCell>{u.email}</TableCell>
                  <TableCell>{u.role}</TableCell>
                  <TableCell align="right"><Button size="small" variant="contained" onClick={() => promote(u)}>Make admin</Button></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
      )}
    </Box>
  );
}
