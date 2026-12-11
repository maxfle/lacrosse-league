import { ChangeEvent, useCallback, useEffect, useRef, useState } from 'react';
import {
  Container, Typography, Box, Tabs, Tab, Card,
  Table, TableBody, TableCell, TableContainer, TableHead, TableRow,
  Paper, Button, TextField, Grid, Alert, Chip, Select, MenuItem,
  FormControl, InputLabel, Switch,
} from '@mui/material';
import UploadIcon from '@mui/icons-material/Upload';
import DownloadIcon from '@mui/icons-material/Download';
import AddIcon from '@mui/icons-material/Add';
import api from '../../api/axios';
import { errorMessage } from '../../api/errorMessage';
import { useAuthStore } from '../../store/authStore';
import TeamRequests from './TeamRequests';
import PlayerEditDialog from './PlayerEditDialog';

interface Team {
  id: string;
  school_name: string;
  season_year: number;
  conference_id: string;
  conference_name: string;
}

interface ManagedPlayer {
  id: string;
  first_name: string;
  last_name: string;
  jersey_number: string;
  position: string;
  grad_year: number;
  email: string;
  email_requested: boolean;
  email_approved: boolean;
}

interface ScheduledGame {
  id: string;
  game_date: string;
  game_type: string;
  status: string;
  home_team_id: string;
  home_team_name: string;
  away_team_name: string;
}

type Message = { severity: 'success' | 'error'; text: string } | null;

// The stats a coach records for each player. Saves and goals allowed are for goalies only.
// "Shots" is the total; shots off goal are stored as shots minus shots on goal.
const STATS = [
  { key: 'goals', label: 'G', name: 'Goals' },
  { key: 'shots', label: 'Sh', name: 'Shots' },
  { key: 'shots_on_cage', label: 'SOG', name: 'Shots on goal' },
  { key: 'assists', label: 'A', name: 'Assists' },
  { key: 'ground_balls', label: 'GB', name: 'Ground balls' },
  { key: 'faceoffs_won', label: 'FOW', name: 'Faceoff wins' },
  { key: 'caused_turnovers', label: 'CT', name: 'Caused turnovers' },
  { key: 'saves', label: 'Sv', name: 'Saves', goalieOnly: true },
  { key: 'goals_allowed', label: 'GA', name: 'Goals allowed', goalieOnly: true },
] as const;

interface SavedTeamStats {
  periods: { period_number: number; home_score: number; away_score: number }[];
  players: ({ player_id: string } & Record<string, number>)[];
}

function StatEntryGrid({ teamId, game }: { teamId: string; game: ScheduledGame }) {
  const [roster, setRoster] = useState<ManagedPlayer[]>([]);
  const [error, setError] = useState('');
  const [rows, setRows] = useState<Record<string, Record<string, number>>>({});
  const [periods, setPeriods] = useState([
    { period_number: 1, home_score: 0, away_score: 0 },
    { period_number: 2, home_score: 0, away_score: 0 },
    { period_number: 3, home_score: 0, away_score: 0 },
    { period_number: 4, home_score: 0, away_score: 0 },
  ]);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    // A finished game opens with what was already saved, so editing never starts from zeros.
    const saved = game.status === 'completed'
      ? api.get<SavedTeamStats>(`/games/${game.id}/team-stats/${teamId}`).then((r) => r.data).catch(() => null)
      : Promise.resolve(null);
    Promise.all([api.get<ManagedPlayer[]>(`/teams/${teamId}/managed-roster`), saved]).then(([r, existing]) => {
      setRoster(r.data);
      const initial: typeof rows = {};
      r.data.forEach((p) => {
        const line = existing?.players.find((x) => x.player_id === p.id);
        initial[p.id] = Object.fromEntries(STATS.map((s) => [s.key, Number(line?.[s.key]) || 0]));
        initial[p.id].shots = (Number(line?.shots_on_cage) || 0) + (Number(line?.shots_off_cage) || 0);
      });
      setRows(initial);
      if (existing?.periods.length) setPeriods(existing.periods);
    });
  }, [teamId, game.id, game.status]);

  const updateCell = (playerId: string, stat: string, val: string) => {
    setRows((prev) => ({ ...prev, [playerId]: { ...prev[playerId], [stat]: Number(val) || 0 } }));
  };

  const addOT = () => {
    setPeriods((prev) => [...prev, { period_number: prev.length + 1, home_score: 0, away_score: 0 }]);
  };

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const tooMany = roster.find((p) => (rows[p.id]?.shots_on_cage ?? 0) > (rows[p.id]?.shots ?? 0));
      if (tooMany) {
        setError(`Shots on goal cannot be more than shots (${tooMany.first_name} ${tooMany.last_name}).`);
        return;
      }
      const playerStats = roster.map((p) => {
        const { shots, ...line } = rows[p.id];
        return { player_id: p.id, team_id: teamId, ...line, shots_off_cage: shots - line.shots_on_cage };
      });
      await api.post(`/games/${game.id}/stats`, { periods, playerStats });
      setSaved(true);
    } catch (err) {
      setError(errorMessage(err, 'Could not save the stats'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Box>
      {saved && <Alert severity="success" sx={{ mb: 2 }}>Stats saved successfully!</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {/* Period scores */}
      <Typography variant="subtitle2" gutterBottom>
        Score by Period (Home: {game.home_team_name}, Away: {game.away_team_name})
      </Typography>
      <Box sx={{ display: 'flex', gap: 2, mb: 3, flexWrap: 'wrap', alignItems: 'center' }}>
        {periods.map((p, i) => (
          <Box key={p.period_number} sx={{ display: 'flex', flexDirection: 'column', gap: 0.5 }}>
            <Typography variant="caption" textAlign="center">{p.period_number <= 4 ? `Q${p.period_number}` : `OT${p.period_number - 4}`}</Typography>
            <TextField
              size="small" type="number" label="Home" sx={{ width: 60 }}
              value={p.home_score}
              onChange={(e) => setPeriods((prev) => prev.map((q, j) => j === i ? { ...q, home_score: Number(e.target.value) } : q))}
              inputProps={{ min: 0 }}
            />
            <TextField
              size="small" type="number" label="Away" sx={{ width: 60 }}
              value={p.away_score}
              onChange={(e) => setPeriods((prev) => prev.map((q, j) => j === i ? { ...q, away_score: Number(e.target.value) } : q))}
              inputProps={{ min: 0 }}
            />
          </Box>
        ))}
        <Button size="small" startIcon={<AddIcon />} onClick={addOT} variant="outlined">Add OT</Button>
      </Box>

      {/* Player stat grid */}
      <Typography variant="caption" color="text.secondary" display="block" mb={1}>
        G goals, Sh shots, SOG shots on goal, A assists, GB ground balls, FOW faceoff wins, CT caused turnovers,
        Sv saves and GA goals allowed (goalies only).
      </Typography>
      <TableContainer component={Paper} variant="outlined" sx={{ overflowX: 'auto' }}>
        <Table size="small" sx={{ minWidth: 640 }}>
          <TableHead>
            <TableRow sx={{ bgcolor: 'primary.dark' }}>
              <TableCell sx={{ color: 'white', fontWeight: 700, minWidth: 140 }}>Player</TableCell>
              {STATS.map((s) => (
                <TableCell key={s.key} align="center" sx={{ color: 'white', fontWeight: 700, minWidth: 45 }}>
                  {s.label}
                </TableCell>
              ))}
            </TableRow>
          </TableHead>
          <TableBody>
            {roster.map((p) => (
              <TableRow key={p.id} hover>
                <TableCell>
                  <Typography variant="body2">#{p.jersey_number} {p.first_name} {p.last_name}</Typography>
                  <Typography variant="caption" color="text.secondary" sx={{ textTransform: 'capitalize' }}>{p.position.replace('_', ' ')}</Typography>
                </TableCell>
                {STATS.map((stat) => (
                  <TableCell key={stat.key} align="center" sx={{ p: 0.5 }}>
                    <TextField
                      type="number"
                      size="small"
                      value={rows[p.id]?.[stat.key] ?? 0}
                      disabled={'goalieOnly' in stat && p.position !== 'goalie'}
                      onChange={(e) => updateCell(p.id, stat.key, e.target.value)}
                      inputProps={{ min: 0, 'aria-label': `${stat.name} for ${p.first_name} ${p.last_name}`, style: { textAlign: 'center', padding: '4px 2px', width: 36 } }}
                      sx={{ '& fieldset': { border: 'none' } }}
                    />
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableContainer>

      <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
        <Button variant="contained" onClick={save} disabled={saving}>
          {saving ? 'Saving...' : 'Save Game Stats'}
        </Button>
      </Box>
    </Box>
  );
}

const EMPTY_GAME = {
  opponentId: '', venue: 'home', gameDate: '', gameType: 'regular_season',
  isConference: true, isInState: true, fieldName: '', fieldAddress: '',
};

export default function CoachDashboard() {
  const [tab, setTab] = useState(0);
  const [teams, setTeams] = useState<Team[] | null>(null);
  const [opponents, setOpponents] = useState<Team[]>([]);
  const [selectedTeam, setSelectedTeam] = useState('');
  const [roster, setRoster] = useState<ManagedPlayer[]>([]);
  const [schedule, setSchedule] = useState<ScheduledGame[]>([]);
  const [selectedGame, setSelectedGame] = useState<ScheduledGame | null>(null);
  const [rosterMsg, setRosterMsg] = useState<Message>(null);
  const [gameMsg, setGameMsg] = useState<Message>(null);
  const [newGame, setNewGame] = useState(EMPTY_GAME);
  const [editing, setEditing] = useState<ManagedPlayer | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const user = useAuthStore((s) => s.user);

  const team = teams?.find((t) => t.id === selectedTeam);

  useEffect(() => {
    api.get<Team[]>('/teams/mine')
      .then((r) => {
        setTeams(r.data);
        setSelectedTeam(r.data[0]?.id ?? '');
      })
      .catch((err) => {
        setTeams([]);
        setRosterMsg({ severity: 'error', text: errorMessage(err, 'Could not load your teams') });
      });
    api.get<Team[]>('/teams').then((r) => setOpponents(r.data));
  }, []);

  const loadRoster = useCallback(async (teamId: string) => {
    const r = await api.get<ManagedPlayer[]>(`/teams/${teamId}/managed-roster`);
    setRoster(r.data);
  }, []);

  const loadSchedule = useCallback(async (teamId: string) => {
    const r = await api.get<ScheduledGame[]>(`/teams/${teamId}/schedule`);
    setSchedule(r.data);
  }, []);

  useEffect(() => {
    setRoster([]);
    setSchedule([]);
    setSelectedGame(null);
    setNewGame(EMPTY_GAME);
    setGameMsg(null);
    if (!selectedTeam) return;
    loadRoster(selectedTeam);
    loadSchedule(selectedTeam);
  }, [selectedTeam, loadRoster, loadSchedule]);

  const removePlayer = async (p: ManagedPlayer) => {
    if (!window.confirm(`Remove ${p.first_name} ${p.last_name} from this roster? Their past stats are kept.`)) return;
    try {
      await api.delete(`/teams/${selectedTeam}/roster/${p.id}`);
      setRosterMsg({ severity: 'success', text: `${p.first_name} ${p.last_name} was removed from the roster.` });
      await loadRoster(selectedTeam);
    } catch (err) {
      setRosterMsg({ severity: 'error', text: errorMessage(err, 'Could not remove the player') });
    }
  };

  const handleCsvUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file || !selectedTeam) return;
    const form = new FormData();
    form.append('roster', file);
    form.append('teamId', selectedTeam);
    try {
      const r = await api.post<{ imported: number; inviteFailures: string[] }>(
        '/players/csv-upload', form, { headers: { 'Content-Type': 'multipart/form-data' } }
      );
      const failed = r.data.inviteFailures.length
        ? ` Invitation email failed for: ${r.data.inviteFailures.join(', ')}.`
        : '';
      setRosterMsg({ severity: failed ? 'error' : 'success', text: `Imported ${r.data.imported} player(s).${failed}` });
      await loadRoster(selectedTeam);
    } catch (err) {
      setRosterMsg({ severity: 'error', text: errorMessage(err, 'Upload failed') });
    } finally {
      // lets the same file be chosen again after fixing it
      input.value = '';
    }
  };

  // A plain link cannot send the login token, so fetch the file and save it.
  const downloadTemplate = async () => {
    const r = await api.get<Blob>('/players/csv-template', { responseType: 'blob' });
    const url = URL.createObjectURL(r.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'roster_template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const setApproval = async (playerId: string, approved: boolean) => {
    try {
      await api.patch(`/players/${playerId}/email-approval`, { approved });
      await loadRoster(selectedTeam);
    } catch (err) {
      setRosterMsg({ severity: 'error', text: errorMessage(err, 'Could not update approval') });
    }
  };

  const addGame = async () => {
    const { opponentId, venue, ...details } = newGame;
    if (!selectedTeam || !opponentId || !details.gameDate) {
      setGameMsg({ severity: 'error', text: 'Choose an opponent and a date.' });
      return;
    }
    const home = venue === 'home';
    try {
      await api.post('/games', {
        ...details,
        homeTeamId: home ? selectedTeam : opponentId,
        awayTeamId: home ? opponentId : selectedTeam,
      });
      setGameMsg({ severity: 'success', text: 'Game added.' });
      await loadSchedule(selectedTeam);
    } catch (err) {
      setGameMsg({ severity: 'error', text: errorMessage(err, 'Failed to add game') });
    }
  };

  const pickOpponent = (opponentId: string) => {
    const opponent = opponents.find((t) => t.id === opponentId);
    setNewGame((g) => ({ ...g, opponentId, isConference: opponent?.conference_id === team?.conference_id }));
  };

  const yesNo = (label: string, key: 'isConference' | 'isInState') => (
    <Grid item xs={6} sm={2}>
      <FormControl fullWidth size="small">
        <InputLabel>{label}</InputLabel>
        <Select value={newGame[key] ? 'yes' : 'no'} label={label}
          onChange={(e) => setNewGame((g) => ({ ...g, [key]: e.target.value === 'yes' }))}>
          <MenuItem value="yes">Yes</MenuItem>
          <MenuItem value="no">No</MenuItem>
        </Select>
      </FormControl>
    </Grid>
  );

  const headerRow = (headings: string[]) => (
    <TableHead>
      <TableRow sx={{ bgcolor: 'primary.dark' }}>
        {headings.map((h) => (
          <TableCell key={h} sx={{ color: 'white', fontWeight: 700 }}>{h}</TableCell>
        ))}
      </TableRow>
    </TableHead>
  );

  return (
    <Container maxWidth="lg" sx={{ py: 4 }}>
      <Typography variant="h4" fontWeight={700} mb={3}>Coach Dashboard</Typography>
      <Typography variant="body2" color="text.secondary" mb={3}>
        Welcome, {user?.firstName}. Manage your team's roster, schedule, and game statistics below.
      </Typography>

      {teams?.length === 0 && !rosterMsg && (
        <Alert severity="info" sx={{ mb: 3 }}>You are not assigned to a team yet. Request one below.</Alert>
      )}
      {teams?.length === 0 && <TeamRequests />}
      {teams && teams.length > 1 && (
        <FormControl size="small" sx={{ minWidth: 280, mb: 2 }}>
          <InputLabel>Team</InputLabel>
          <Select value={selectedTeam} label="Team" onChange={(e) => setSelectedTeam(e.target.value)}>
            {teams.map((t) => (
              <MenuItem key={t.id} value={t.id}>{t.school_name} ({t.season_year})</MenuItem>
            ))}
          </Select>
        </FormControl>
      )}
      {teams?.length === 1 && (
        <Typography variant="h6" mb={2}>{teams[0].school_name} ({teams[0].season_year})</Typography>
      )}

      <Tabs value={tab} onChange={(_, v) => setTab(v)} sx={{ borderBottom: 1, borderColor: 'divider', mb: 3 }}>
        <Tab label="Roster" />
        <Tab label="Schedule" />
        <Tab label="Enter Stats" />
      </Tabs>

      {/* Roster tab */}
      {tab === 0 && (
        <Box>
          <Typography variant="h6" gutterBottom>Roster Management</Typography>
          <Card variant="outlined" sx={{ p: 3, mb: 3 }}>
            <Typography variant="body2" gutterBottom>
              Download the CSV template, fill it in with your players, then upload it to create or update your roster.
              New players receive an email invitation.
            </Typography>
            <Box sx={{ display: 'flex', gap: 2, mt: 2, flexWrap: 'wrap' }}>
              <Button variant="outlined" startIcon={<DownloadIcon />} onClick={downloadTemplate}>
                Download Template
              </Button>
              <Button variant="contained" startIcon={<UploadIcon />} disabled={!selectedTeam}
                onClick={() => fileRef.current?.click()}>
                Upload Roster CSV
              </Button>
              <input ref={fileRef} data-testid="roster-file" type="file" accept=".csv" hidden onChange={handleCsvUpload} />
            </Box>
            {rosterMsg && <Alert severity={rosterMsg.severity} sx={{ mt: 2 }}>{rosterMsg.text}</Alert>}
          </Card>

          {roster.length > 0 && (
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                {headerRow(['#', 'Name', 'Position', 'Grad Year', 'Email', 'Share email publicly', ''])}
                <TableBody>
                  {roster.map((p) => (
                    <TableRow key={p.id}>
                      <TableCell>{p.jersey_number}</TableCell>
                      <TableCell>{p.first_name} {p.last_name}</TableCell>
                      <TableCell sx={{ textTransform: 'capitalize' }}>{p.position.replace('_', ' ')}</TableCell>
                      <TableCell>{p.grad_year}</TableCell>
                      <TableCell>{p.email}</TableCell>
                      <TableCell>
                        <Switch checked={p.email_approved}
                          inputProps={{ 'aria-label': `Approve email for ${p.first_name} ${p.last_name}` }}
                          onChange={(e) => setApproval(p.id, e.target.checked)} />
                        {p.email_requested && !p.email_approved && <Chip label="Requested" size="small" color="warning" />}
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        <Button size="small" aria-label={`Edit ${p.first_name} ${p.last_name}`} onClick={() => setEditing(p)}>Edit</Button>
                        <Button size="small" color="error" aria-label={`Remove ${p.first_name} ${p.last_name}`} onClick={() => removePlayer(p)}>Remove</Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Box>
      )}

      {editing && (
        <PlayerEditDialog
          player={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); loadRoster(selectedTeam); }}
        />
      )}

      {/* Schedule tab */}
      {tab === 1 && (
        <Box>
          <Typography variant="h6" gutterBottom>Add Game</Typography>
          {gameMsg && <Alert severity={gameMsg.severity} sx={{ mb: 2 }}>{gameMsg.text}</Alert>}
          <Card variant="outlined" sx={{ p: 3, mb: 3 }}>
            <Grid container spacing={2}>
              <Grid item xs={12} sm={5}>
                <TextField fullWidth size="small" label="Game Date & Time" type="datetime-local"
                  InputLabelProps={{ shrink: true }}
                  value={newGame.gameDate} onChange={(e) => setNewGame((g) => ({ ...g, gameDate: e.target.value }))} />
              </Grid>
              <Grid item xs={12} sm={5}>
                <FormControl fullWidth size="small">
                  <InputLabel>Opponent</InputLabel>
                  <Select value={newGame.opponentId} label="Opponent" onChange={(e) => pickOpponent(e.target.value)}>
                    {opponents
                      .filter((t) => t.id !== selectedTeam && t.season_year === team?.season_year)
                      .map((t) => <MenuItem key={t.id} value={t.id}>{t.school_name}</MenuItem>)}
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={2}>
                <FormControl fullWidth size="small">
                  <InputLabel>Home/Away</InputLabel>
                  <Select value={newGame.venue} label="Home/Away"
                    onChange={(e) => setNewGame((g) => ({ ...g, venue: e.target.value }))}>
                    <MenuItem value="home">Home</MenuItem>
                    <MenuItem value="away">Away</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              <Grid item xs={12} sm={4}>
                <FormControl fullWidth size="small">
                  <InputLabel>Game Type</InputLabel>
                  <Select value={newGame.gameType} label="Game Type"
                    onChange={(e) => setNewGame((g) => ({ ...g, gameType: e.target.value }))}>
                    <MenuItem value="regular_season">Regular Season</MenuItem>
                    <MenuItem value="playoff">Playoff</MenuItem>
                    <MenuItem value="tournament">Tournament</MenuItem>
                    <MenuItem value="scrimmage">Scrimmage</MenuItem>
                  </Select>
                </FormControl>
              </Grid>
              {yesNo('Conf?', 'isConference')}
              {yesNo('In State?', 'isInState')}
              <Grid item xs={12} sm={4}>
                <TextField fullWidth size="small" label="Field Name"
                  value={newGame.fieldName} onChange={(e) => setNewGame((g) => ({ ...g, fieldName: e.target.value }))} />
              </Grid>
              <Grid item xs={12}>
                <TextField fullWidth size="small" label="Field Address"
                  value={newGame.fieldAddress} onChange={(e) => setNewGame((g) => ({ ...g, fieldAddress: e.target.value }))} />
              </Grid>
              <Grid item xs={12}>
                <Button variant="contained" onClick={addGame} disabled={!selectedTeam}>Add Game</Button>
              </Grid>
            </Grid>
          </Card>

          {schedule.length > 0 && (
            <TableContainer component={Paper} variant="outlined">
              <Table size="small">
                {headerRow(['Date', 'Opponent', 'Type', 'Status', 'Action'])}
                <TableBody>
                  {schedule.map((g) => (
                    <TableRow key={g.id}>
                      <TableCell>{new Date(g.game_date).toLocaleDateString()}</TableCell>
                      <TableCell>{g.home_team_id === selectedTeam ? g.away_team_name : g.home_team_name}</TableCell>
                      <TableCell sx={{ textTransform: 'capitalize' }}>{g.game_type.replace('_', ' ')}</TableCell>
                      <TableCell>
                        <Chip label={g.status} size="small"
                          color={g.status === 'completed' ? 'success' : g.status === 'scheduled' ? 'primary' : 'default'} />
                      </TableCell>
                      <TableCell>
                        {g.status !== 'cancelled' && (
                          <Button size="small" variant="outlined" onClick={() => { setSelectedGame(g); setTab(2); }}>
                            {g.status === 'completed' ? 'Edit Stats' : 'Enter Stats'}
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Box>
      )}

      {/* Stats entry tab */}
      {tab === 2 && (
        <Box>
          <Typography variant="h6" gutterBottom>
            Enter Game Stats{selectedGame ? `: ${selectedGame.away_team_name} at ${selectedGame.home_team_name}, ${new Date(selectedGame.game_date).toLocaleDateString()}` : ''}
          </Typography>
          {selectedGame && selectedTeam
            ? <StatEntryGrid key={selectedGame.id} teamId={selectedTeam} game={selectedGame} />
            : <Typography variant="body2" color="text.secondary">Select a game from the Schedule tab to enter stats.</Typography>}
        </Box>
      )}
    </Container>
  );
}
