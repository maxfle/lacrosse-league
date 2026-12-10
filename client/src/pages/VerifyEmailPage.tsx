import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Box, CircularProgress } from '@mui/material';
import api from '../api/axios';
import { errorMessage } from '../api/errorMessage';
import AuthCard from '../components/AuthCard';

export default function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [verified, setVerified] = useState(false);
  const [error, setError] = useState(token ? '' : 'This link is missing its token.');
  // The token works only once, and StrictMode runs effects twice in development.
  const sent = useRef(false);

  useEffect(() => {
    if (!token || sent.current) return;
    sent.current = true;
    api.get('/auth/verify-email', { params: { token } })
      .then(() => setVerified(true))
      .catch((err: unknown) => setError(errorMessage(err, 'Verification failed')));
  }, [token]);

  return (
    <AuthCard title="Verify email">
      {verified && <Alert severity="success">Your email is verified. You can now log in.</Alert>}
      {error && <Alert severity="error">{error}</Alert>}
      {!verified && !error && <Box textAlign="center"><CircularProgress /></Box>}
    </AuthCard>
  );
}
