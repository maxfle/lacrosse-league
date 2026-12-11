import { useState } from 'react';
import { Dialog, DialogTitle, DialogContent, DialogActions, TextField, Button, Alert, MenuItem, Stack } from '@mui/material';
import api from '../../api/axios';
import { errorMessage } from '../../api/errorMessage';

export interface EditablePlayer {
  id: string;
  first_name: string;
  last_name: string;
  jersey_number: string;
  position: string;
  grad_year: number;
}

const POSITIONS = ['attack', 'midfield', 'defense', 'goalie', 'faceoff_specialist', 'lsm'];

export default function PlayerEditDialog({ player, onClose, onSaved }: { player: EditablePlayer; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    first_name: player.first_name,
    last_name: player.last_name,
    jersey_number: player.jersey_number,
    position: player.position,
    grad_year: String(player.grad_year),
  });
  const [error, setError] = useState('');
  const set = (field: keyof typeof form) => (e: { target: { value: string } }) => setForm((f) => ({ ...f, [field]: e.target.value }));

  const save = async () => {
    setError('');
    try {
      await api.patch(`/players/${player.id}`, { ...form, grad_year: Number(form.grad_year) });
      onSaved();
    } catch (err) {
      setError(errorMessage(err, 'Could not save the player. Try again.'));
    }
  };

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="xs">
      <DialogTitle>Edit player</DialogTitle>
      <DialogContent>
        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
        <Stack spacing={2} sx={{ mt: 1 }}>
          <TextField label="First name" size="small" value={form.first_name} onChange={set('first_name')} />
          <TextField label="Last name" size="small" value={form.last_name} onChange={set('last_name')} />
          <TextField label="Jersey number" size="small" value={form.jersey_number} onChange={set('jersey_number')} />
          <TextField label="Position" size="small" select value={form.position} onChange={set('position')}>
            {POSITIONS.map((p) => <MenuItem key={p} value={p} sx={{ textTransform: 'capitalize' }}>{p.replace('_', ' ')}</MenuItem>)}
          </TextField>
          <TextField label="Graduation year" size="small" value={form.grad_year} onChange={set('grad_year')} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save}>Save player</Button>
      </DialogActions>
    </Dialog>
  );
}
