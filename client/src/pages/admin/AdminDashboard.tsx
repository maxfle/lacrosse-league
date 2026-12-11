import { useEffect, useState } from 'react';
import {
  Container, Typography, Box, Tabs, Tab, Card,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Paper, Button, Alert, TextField, Select, MenuItem, FormControl,
  InputLabel, Grid,
} from '@mui/material';
import CheckIcon from '@mui/icons-material/Check';
import CloseIcon from '@mui/icons-material/Close';
import api from '../../api/axios';
import { errorMessage } from '../../api/errorMessage';
import { useAuthStore } from '../../store/authStore';
import ArticlesManager from './ArticlesManager';
import PromoteUsers from './PromoteUsers';
import LeaguesManager from './LeaguesManager';

interface PendingCoach { id: string; email: string; first_name: string; last_name: string; created_at: string; }
interface RecruitingPeriod { period_type: string; start_date: string; end_date: string; }

function PendingCoaches() {
  const [coaches, setCoaches] = useState<PendingCoach[]>([]);
  const [message, setMessage] = useState('');

  useEffect(() => {
    api.get('/admin/pending-coaches').then((r) => setCoaches(r.data));
  }, []);

  const [error, setError] = useState('');

  const handle = async (userId: string, approved: boolean) => {
    setError('');
    try {
      await api.post('/admin/approve-coach', { userId, approved });
      setCoaches((prev) => prev.filter((c) => c.id !== userId));
      setMessage(`Coach ${approved ? 'approved' : 'rejected'}.`);
    } catch (err) {
      setError(errorMessage(err, 'Could not update this coach. Try again.'));
    }
  };

  return (
    <Box>
      <Typography variant="h6" gutterBottom>Pending Coach Approvals</Typography>
      {message && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage('')}>{message}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {coaches.length === 0
        ? <Typography variant="body2" color="text.secondary">No pending approvals.</Typography>
        : (
          <TableContainer component={Paper} variant="outlined">
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: 'primary.dark' }}>
                  {['Name', 'Email', 'Requested', 'Actions'].map((h) => (
                    <TableCell key={h} sx={{ color: 'white', fontWeight: 700 }}>{h}</TableCell>
                  ))}
                </TableRow>
              </TableHead>
              <TableBody>
                {coaches.map((c) => (
                  <TableRow key={c.id}>
                    <TableCell>{c.first_name} {c.last_name}</TableCell>
                    <TableCell>{c.email}</TableCell>
                    <TableCell>{new Date(c.created_at).toLocaleDateString()}</TableCell>
                    <TableCell>
                      <Button size="small" color="success" startIcon={<CheckIcon />} onClick={() => handle(c.id, true)} sx={{ mr: 1 }}>Approve</Button>
                      <Button size="small" color="error" startIcon={<CloseIcon />} onClick={() => handle(c.id, false)}>Reject</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
    </Box>
  );
}

interface PendingTeam {
  id: string; school_name: string; city: string | null; conference_name: string;
  season_year: number; requester_name: string; requester_email: string;
}

function PendingTeams() {
  const [teams, setTeams] = useState<PendingTeam[]>([]);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    api.get<PendingTeam[]>('/admin/team-requests').then((r) => setTeams(r.data)).catch(() => {});
  }, []);

  const decide = async (id: string, approved: boolean) => {
    setMessage('');
    setError('');
    try {
      await api.post(`/admin/team-requests/${id}`, { approved });
      setTeams((prev) => prev.filter((t) => t.id !== id));
      setMessage(approved ? 'Team approved.' : 'Team request rejected.');
    } catch (err) {
      setError(errorMessage(err, 'Could not update this request. Try again.'));
    }
  };

  return (
    <Box mt={4}>
      <Typography variant="h6" gutterBottom>Pending Team Approvals</Typography>
      {message && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage('')}>{message}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {teams.length === 0
        ? <Typography variant="body2" color="text.secondary">No pending teams.</Typography>
        : (
          <TableContainer component={Paper} variant="outlined">
            <Table size="small">
              <TableBody>
                {teams.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell>{t.school_name}{t.city ? `, ${t.city}` : ''}</TableCell>
                    <TableCell>{t.conference_name}, {t.season_year}</TableCell>
                    <TableCell>{t.requester_name} ({t.requester_email})</TableCell>
                    <TableCell align="right">
                      <Button size="small" variant="contained" color="success" startIcon={<CheckIcon />} onClick={() => decide(t.id, true)}>Approve team</Button>{' '}
                      <Button size="small" variant="outlined" color="error" startIcon={<CloseIcon />} onClick={() => decide(t.id, false)}>Reject team</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
    </Box>
  );
}

function RecruitingPeriodManager() {
  const [period, setPeriod] = useState<RecruitingPeriod>({ period_type: 'no_contact', start_date: '', end_date: '' });
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    api.get('/admin/recruiting-period').then((r) => { if (r.data) setPeriod(r.data); });
  }, []);

  const save = async () => {
    setError('');
    try {
      await api.post('/admin/recruiting-period', {
        periodType: period.period_type,
        startDate: period.start_date?.split('T')[0],
        endDate: period.end_date?.split('T')[0],
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err) {
      setSaved(false);
      setError(errorMessage(err, 'Could not save the banner. Try again.'));
    }
  };

  return (
    <Box>
      <Typography variant="h6" gutterBottom>NCAA Recruiting Period Banner</Typography>
      {saved && <Alert severity="success" sx={{ mb: 2 }}>Saved successfully.</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Card variant="outlined" sx={{ p: 2 }}>
        <Grid container spacing={2} alignItems="flex-end">
          <Grid item xs={12} sm={3}>
            <FormControl fullWidth size="small">
              <InputLabel>Period Type</InputLabel>
              <Select value={period.period_type} label="Period Type"
                onChange={(e) => setPeriod((p) => ({ ...p, period_type: e.target.value }))}>
                <MenuItem value="dead">Dead Period</MenuItem>
                <MenuItem value="no_contact">No Contact Period</MenuItem>
                <MenuItem value="contact">Contact Period</MenuItem>
                <MenuItem value="evaluation">Evaluation Period</MenuItem>
              </Select>
            </FormControl>
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField fullWidth size="small" label="Start Date" type="date" InputLabelProps={{ shrink: true }}
              value={period.start_date?.split('T')[0] || ''}
              onChange={(e) => setPeriod((p) => ({ ...p, start_date: e.target.value }))} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <TextField fullWidth size="small" label="End Date" type="date" InputLabelProps={{ shrink: true }}
              value={period.end_date?.split('T')[0] || ''}
              onChange={(e) => setPeriod((p) => ({ ...p, end_date: e.target.value }))} />
          </Grid>
          <Grid item xs={12} sm={3}>
            <Button variant="contained" fullWidth onClick={save}>Save Banner</Button>
          </Grid>
        </Grid>
      </Card>
    </Box>
  );
}

export default function AdminDashboard() {
  const [tab, setTab] = useState(0);
  const isSuperAdmin = useAuthStore((s) => s.user?.role) === 'super_admin';

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Typography variant="h4" fontWeight={700} mb={3}>Admin Dashboard</Typography>
      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tab label="Pending Approvals" />
        <Tab label="Recruiting Period" />
        <Tab label="Articles" />
        <Tab label="Leagues" />
        {isSuperAdmin && <Tab label="Promote Admin" />}
      </Tabs>
      {tab === 0 && <><PendingCoaches /><PendingTeams /></>}
      {tab === 1 && <RecruitingPeriodManager />}
      {tab === 2 && <ArticlesManager />}
      {tab === 3 && <LeaguesManager canCreateLeague={isSuperAdmin} />}
      {tab === 4 && isSuperAdmin && <PromoteUsers />}
    </Container>
  );
}
