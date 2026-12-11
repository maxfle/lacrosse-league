import { useCallback, useEffect, useState } from 'react';
import { Box, Typography, Card, TextField, Button, Alert, Stack, MenuItem, Chip } from '@mui/material';
import api from '../../api/axios';
import { errorMessage } from '../../api/errorMessage';

interface Conference { id: string; name: string; level: string }
interface League { id: string; name: string; sport: string; state: string; conferences: Conference[] }

function AddConference({ leagueId, onDone, onError }: { leagueId: string; onDone: () => void; onError: (m: string) => void }) {
  const [name, setName] = useState('');
  const [level, setLevel] = useState('varsity');

  const add = async () => {
    try {
      await api.post(`/leagues/${leagueId}/conferences`, { name, level });
      setName('');
      onDone();
    } catch (err) {
      onError(errorMessage(err, 'Could not add the conference. Try again.'));
    }
  };

  return (
    <Stack direction="row" spacing={1} mt={1.5}>
      <TextField label="Conference name" size="small" value={name} onChange={(e) => setName(e.target.value)} />
      <TextField label="Level" size="small" select value={level} onChange={(e) => setLevel(e.target.value)} sx={{ minWidth: 120 }}>
        <MenuItem value="varsity">Varsity</MenuItem>
        <MenuItem value="jv">JV</MenuItem>
      </TextField>
      <Button variant="outlined" onClick={add}>Add conference</Button>
    </Stack>
  );
}

export default function LeaguesManager({ canCreateLeague }: { canCreateLeague: boolean }) {
  const [leagues, setLeagues] = useState<League[]>([]);
  const [error, setError] = useState('');
  const [name, setName] = useState('');
  const [state, setState] = useState('AZ');

  const load = useCallback(() => {
    api.get<League[]>('/leagues').then((r) => setLeagues(r.data)).catch(() => {});
  }, []);
  useEffect(load, [load]);

  const createLeague = async () => {
    setError('');
    try {
      await api.post('/leagues', { name, state, sport: 'boys_lacrosse' });
      setName('');
      load();
    } catch (err) {
      setError(errorMessage(err, 'Could not create the league. Try again.'));
    }
  };

  return (
    <Box>
      <Typography variant="h6" gutterBottom>Leagues and Conferences</Typography>
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {leagues.map((l) => (
        <Card key={l.id} variant="outlined" sx={{ p: 2, mb: 2 }}>
          <Typography fontWeight={700}>{l.name}</Typography>
          <Typography variant="body2" color="text.secondary" gutterBottom>
            {l.state} · {l.sport.replace('_', ' ')}
          </Typography>
          <Stack direction="row" spacing={1} flexWrap="wrap">
            {l.conferences.filter((c) => c.id).map((c) => (
              <Chip key={c.id} label={`${c.name} (${c.level === 'jv' ? 'JV' : 'Varsity'})`} size="small" />
            ))}
          </Stack>
          <AddConference leagueId={l.id} onDone={load} onError={setError} />
        </Card>
      ))}
      {canCreateLeague && (
        <Card variant="outlined" sx={{ p: 2 }}>
          <Typography fontWeight={700} gutterBottom>New league (boys lacrosse)</Typography>
          <Stack direction="row" spacing={1}>
            <TextField label="League name" size="small" value={name} onChange={(e) => setName(e.target.value)} />
            <TextField label="State" size="small" value={state} onChange={(e) => setState(e.target.value)} sx={{ width: 90 }} />
            <Button variant="contained" onClick={createLeague}>Create league</Button>
          </Stack>
        </Card>
      )}
    </Box>
  );
}
