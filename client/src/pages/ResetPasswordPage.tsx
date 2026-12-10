import { FormEvent, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Box, Button, TextField } from '@mui/material';
import api from '../api/axios';
import { errorMessage } from '../api/errorMessage';
import AuthCard from '../components/AuthCard';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [password, setPassword] = useState('');
  const [done, setDone] = useState(false);
  const [error, setError] = useState(token ? '' : 'This link is missing its token.');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/auth/reset-password', { token, password });
      setDone(true);
    } catch (err) {
      setError(errorMessage(err, 'Could not reset the password'));
    }
  };

  return (
    <AuthCard title="Reset password">
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {done && <Alert severity="success">Your password has been reset. You can now log in.</Alert>}
      {!done && token && (
        <Box component="form" onSubmit={submit}>
          <TextField label="New password" type="password" fullWidth required sx={{ mb: 2 }}
            value={password} onChange={(e) => setPassword(e.target.value)}
            inputProps={{ minLength: 8 }} helperText="Minimum 8 characters" />
          <Button type="submit" variant="contained" fullWidth>Set password</Button>
        </Box>
      )}
    </AuthCard>
  );
}
