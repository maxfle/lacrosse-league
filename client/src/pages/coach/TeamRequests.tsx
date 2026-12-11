import { useEffect, useState } from 'react';
import {
  Box, Typography, Card, TextField, Button, Alert, Stack, MenuItem, Chip, List, ListItem, ListItemText,
} from '@mui/material';
import api from '../../api/axios';
import { errorMessage } from '../../api/errorMessage';

interface Conference { id: string; name: string; level: string }
interface League { id: string; name: string; conferences: Conference[] }
interface TeamRequest { id: string; school_name: string; conference_name: string; season_year: number; status: 'pending' | 'approved' | 'rejected' }

const STATUS = {
  pending: { label: 'Waiting for approval', color: 'warning' },
  approved: { label: 'Approved', color: 'success' },
  rejected: { label: 'Not approved', color: 'error' },
} as const;

export default function TeamRequests() {
  const [conferences, setConferences] = useState<Conference[]>([]);
  const [requests, setRequests] = useState<TeamRequest[]>([]);
  const [schoolName, setSchoolName] = useState('');
  const [city, setCity] = useState('');
  const [conferenceId, setConferenceId] = useState('');
  const [seasonYear, setSeasonYear] = useState(String(new Date().getFullYear() + 1));
  const [error, setError] = useState('');

  useEffect(() => {
    api.get<League[]>('/leagues').then((r) => setConferences(r.data.flatMap((l) => l.conferences.filter((c) => c.id)))).catch(() => {});
    api.get<TeamRequest[]>('/teams/requests/mine').then((r) => setRequests(r.data)).catch(() => {});
  }, []);

  const submit = async () => {
    setError('');
    try {
      const res = await api.post<TeamRequest>('/teams/requests', { schoolName, city, conferenceId, seasonYear: Number(seasonYear) });
      setRequests((prev) => [res.data, ...prev]);
      setSchoolName('');
      setCity('');
    } catch (err) {
      setError(errorMessage(err, 'Could not send the request. Try again.'));
    }
  };

  return (
    <Box mb={3}>
      <Typography variant="h6" gutterBottom>Request a Team</Typography>
      <Typography variant="body2" color="text.secondary" mb={2}>
        A league admin approves each team. Once approved it appears here and you can manage its roster and games.
      </Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Card variant="outlined" sx={{ p: 2, mb: 2 }}>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2}>
          <TextField label="School name" size="small" value={schoolName} onChange={(e) => setSchoolName(e.target.value)} />
          <TextField label="City (optional)" size="small" value={city} onChange={(e) => setCity(e.target.value)} />
          <TextField label="Conference" size="small" select value={conferenceId} onChange={(e) => setConferenceId(e.target.value)} sx={{ minWidth: 200 }}>
            {conferences.map((c) => (
              <MenuItem key={c.id} value={c.id}>{c.name} ({c.level === 'jv' ? 'JV' : 'Varsity'})</MenuItem>
            ))}
          </TextField>
          <TextField label="Season year" size="small" value={seasonYear} onChange={(e) => setSeasonYear(e.target.value)} sx={{ width: 120 }} />
          <Button variant="contained" onClick={submit}>Request team</Button>
        </Stack>
      </Card>
      {requests.length > 0 && (
        <List dense>
          {requests.map((r) => (
            <ListItem key={r.id} disableGutters divider>
              <ListItemText primary={`${r.school_name} — ${r.conference_name}, ${r.season_year}`} />
              <Chip size="small" label={STATUS[r.status].label} color={STATUS[r.status].color} />
            </ListItem>
          ))}
        </List>
      )}
    </Box>
  );
}
