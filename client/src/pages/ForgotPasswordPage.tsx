import { FormEvent, useState } from 'react';
import { Alert, Box, Button, TextField } from '@mui/material';
import api from '../api/axios';
import { errorMessage } from '../api/errorMessage';
import AuthCard from '../components/AuthCard';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await api.post('/auth/forgot-password', { email });
      setSent(true);
    } catch (err) {
      setError(errorMessage(err, 'Could not send the reset link'));
    }
  };

  return (
    <AuthCard title="Forgot password">
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {sent ? (
        <Alert severity="success">If that email has an account, a reset link has been sent.</Alert>
      ) : (
        <Box component="form" onSubmit={submit}>
          <TextField label="Email" type="email" fullWidth required sx={{ mb: 2 }}
            value={email} onChange={(e) => setEmail(e.target.value)} />
          <Button type="submit" variant="contained" fullWidth>Send reset link</Button>
        </Box>
      )}
    </AuthCard>
  );
}
