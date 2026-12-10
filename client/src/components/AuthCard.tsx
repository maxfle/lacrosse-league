import { ReactNode } from 'react';
import { Link as RouterLink } from 'react-router-dom';
import { Container, Card, CardContent, Typography } from '@mui/material';

export default function AuthCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Container maxWidth="xs" sx={{ py: 8 }}>
      <Card>
        <CardContent sx={{ p: 4 }}>
          <Typography variant="h5" fontWeight={700} textAlign="center" mb={3}>{title}</Typography>
          {children}
          <Typography variant="body2" textAlign="center" mt={2}>
            <RouterLink to="/login">Back to log in</RouterLink>
          </Typography>
        </CardContent>
      </Card>
    </Container>
  );
}
