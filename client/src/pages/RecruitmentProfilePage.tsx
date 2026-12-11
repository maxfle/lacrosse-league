import { ChangeEvent, useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Container, Typography, Box, Card, CardContent, Grid, Chip,
  TextField, Button, Alert, Divider, List, ListItem,
  ListItemText, MenuItem,
} from '@mui/material';
import AddIcon from '@mui/icons-material/Add';
import VideoLibraryIcon from '@mui/icons-material/VideoLibrary';
import api from '../api/axios';
import { errorMessage } from '../api/errorMessage';

interface Profile {
  first_name: string;
  last_name: string;
  is_public: boolean;
  public_requested?: boolean;
  commitment_status: string;
  committed_to?: string | null;
  gpa?: string | null;
  possible_majors?: string | null;
  travel_clubs?: string | null;
  awards?: string | null;
  extracurriculars?: string | null;
  phone?: string | null;
  parent_name?: string | null;
  parent_phone?: string | null;
  parent_email?: string | null;
  highlightLinks: { id: string; url: string; label: string | null }[];
  isOwner: boolean;
  canManage: boolean;
  exists: boolean;
}

type Field = 'gpa' | 'possible_majors' | 'travel_clubs' | 'awards' | 'extracurriculars' |
  'commitment_status' | 'committed_to' | 'phone' | 'parent_name' | 'parent_phone' | 'parent_email';

type Message = { severity: 'success' | 'error'; text: string } | null;

const COMMITMENT_LABELS: Record<string, string> = {
  uncommitted: 'Uncommitted',
  has_offer: 'Has Offer',
  committed: 'Committed',
  signed: 'Signed NLI',
};

const COMMITMENT_COLORS: Record<string, 'default' | 'primary' | 'success' | 'secondary'> = {
  uncommitted: 'default',
  has_offer: 'primary',
  committed: 'success',
  signed: 'secondary',
};

export default function RecruitmentProfilePage() {
  const { playerId } = useParams();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Partial<Record<Field, string>>>({});
  const [newLink, setNewLink] = useState({ url: '', label: '' });
  const [message, setMessage] = useState<Message>(null);

  const load = useCallback(async () => {
    const r = await api.get<Profile>(`/recruitment/${playerId}`);
    setProfile(r.data);
    return r.data;
  }, [playerId]);

  useEffect(() => {
    setProfile(null);
    setError('');
    load()
      .then((data) => {
        setForm(Object.fromEntries(Object.entries(data).filter(([, v]) => typeof v === 'string')));
        // nothing saved yet: go straight to the form
        setEditing(!data.exists);
      })
      .catch((err) => setError(errorMessage(err, 'Access denied')));
  }, [load]);

  const attempt = async (action: () => Promise<unknown>, success: string) => {
    setMessage(null);
    try {
      await action();
      await load();
      setMessage({ severity: 'success', text: success });
      return true;
    } catch (err) {
      setMessage({ severity: 'error', text: errorMessage(err, 'Something went wrong') });
      return false;
    }
  };

  const save = async () => {
    const saved = await attempt(() => api.post('/recruitment', {
      playerId,
      gpa: form.gpa,
      possibleMajors: form.possible_majors,
      travelClubs: form.travel_clubs,
      awards: form.awards,
      commitmentStatus: form.commitment_status,
      committedTo: form.committed_to,
      extracurriculars: form.extracurriculars,
      phone: form.phone,
      parentName: form.parent_name,
      parentPhone: form.parent_phone,
      parentEmail: form.parent_email,
    }), 'Saved.');
    if (saved) setEditing(false);
  };

  const addLink = async () => {
    if (!newLink.url) return;
    const added = await attempt(() => api.post(`/recruitment/${playerId}/highlight-links`, newLink), 'Link added.');
    if (added) setNewLink({ url: '', label: '' });
  };

  const requestPublic = () =>
    attempt(() => api.post(`/recruitment/${playerId}/request-public`), 'Request sent to your coach.');

  const toggleVisibility = () =>
    attempt(() => api.patch(`/recruitment/${playerId}/visibility`, { isPublic: !profile?.is_public }), 'Visibility updated.');

  if (error) return <Container sx={{ py: 4 }}><Alert severity="error">{error}</Alert></Container>;
  if (!profile) return null;

  const field = (name: Field) => ({
    fullWidth: true,
    size: 'small' as const,
    value: form[name] ?? '',
    onChange: (e: ChangeEvent<HTMLInputElement>) => setForm((f) => ({ ...f, [name]: e.target.value })),
  });

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', mb: 3, flexWrap: 'wrap', gap: 2 }}>
        <Box>
          <Typography variant="h4" fontWeight={700}>{profile.first_name} {profile.last_name}</Typography>
          <Typography variant="subtitle1" color="text.secondary">Recruitment Profile</Typography>
        </Box>
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
          <Chip
            label={profile.is_public ? 'Public' : 'Private'}
            color={profile.is_public ? 'success' : 'default'}
            variant="outlined"
          />
          <Chip
            label={COMMITMENT_LABELS[profile.commitment_status] || profile.commitment_status}
            color={COMMITMENT_COLORS[profile.commitment_status]}
          />
          {profile.canManage && profile.exists && (
            <Button
              size="small" variant="outlined" onClick={toggleVisibility}
              disabled={!profile.is_public && !profile.public_requested}
            >
              {profile.is_public ? 'Make Private' : 'Make Public'}
            </Button>
          )}
          {profile.canManage && profile.exists && !profile.is_public && !profile.public_requested && (
            <Typography variant="caption" color="text.secondary">
              Waiting for {profile.first_name} to ask for this to be public.
            </Typography>
          )}
          {profile.isOwner && profile.exists && !profile.is_public && (
            profile.public_requested
              ? <Typography variant="caption" color="text.secondary">Waiting for your coach to approve.</Typography>
              : <Button size="small" variant="outlined" onClick={requestPublic}>Request Public</Button>
          )}
          {profile.isOwner && profile.exists && (
            <Button size="small" variant="contained" onClick={() => setEditing(!editing)}>
              {editing ? 'Cancel' : 'Edit Profile'}
            </Button>
          )}
        </Box>
      </Box>

      {message && (
        <Alert severity={message.severity} sx={{ mb: 2 }} onClose={() => setMessage(null)}>{message.text}</Alert>
      )}

      {editing ? (
        <Card variant="outlined" sx={{ p: 3, mb: 3 }}>
          <Grid container spacing={2}>
            <Grid item xs={6} sm={3}>
              <TextField label="GPA" type="number" {...field('gpa')}
                inputProps={{ step: '0.01', min: 0, max: 4 }} />
            </Grid>
            <Grid item xs={6} sm={9}>
              <TextField label="Possible Majors" {...field('possible_majors')} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Travel Clubs" {...field('travel_clubs')} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Awards" {...field('awards')} />
            </Grid>
            <Grid item xs={12}>
              <TextField label="Extracurricular Activities" multiline rows={2} {...field('extracurriculars')} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Commitment status" select {...field('commitment_status')}>
                {Object.entries(COMMITMENT_LABELS).map(([value, label]) => (
                  <MenuItem key={value} value={value}>{label}</MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Committed to (school)" {...field('committed_to')} />
            </Grid>
            <Grid item xs={12}><Divider>Contact Info (Coaches Only)</Divider></Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="Player Phone" {...field('phone')} />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="Parent / Guardian Name" {...field('parent_name')} />
            </Grid>
            <Grid item xs={12} sm={4}>
              <TextField label="Parent Phone" {...field('parent_phone')} />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField label="Parent Email" {...field('parent_email')} />
            </Grid>
          </Grid>
          <Box sx={{ display: 'flex', justifyContent: 'flex-end', mt: 2 }}>
            <Button variant="contained" onClick={save}>Save Profile</Button>
          </Box>
        </Card>
      ) : (
        <Grid container spacing={3} sx={{ mb: 3 }}>
          <Grid item xs={12} sm={6}>
            <Card variant="outlined">
              <CardContent>
                <Typography variant="subtitle2" color="text.secondary" gutterBottom>Academic</Typography>
                <Typography><strong>GPA:</strong> {profile.gpa ?? 'Not provided'}</Typography>
                <Typography><strong>Possible Majors:</strong> {profile.possible_majors || 'Not provided'}</Typography>
              </CardContent>
            </Card>
          </Grid>
          <Grid item xs={12} sm={6}>
            <Card variant="outlined">
              <CardContent>
                <Typography variant="subtitle2" color="text.secondary" gutterBottom>Athletics</Typography>
                <Typography><strong>Travel Clubs:</strong> {profile.travel_clubs || 'Not provided'}</Typography>
                <Typography><strong>Awards:</strong> {profile.awards || 'Not provided'}</Typography>
              </CardContent>
            </Card>
          </Grid>
          {profile.extracurriculars && (
            <Grid item xs={12}>
              <Card variant="outlined">
                <CardContent>
                  <Typography variant="subtitle2" color="text.secondary" gutterBottom>Extracurriculars</Typography>
                  <Typography>{profile.extracurriculars}</Typography>
                </CardContent>
              </Card>
            </Grid>
          )}
          {(profile.phone || profile.parent_name || profile.parent_phone || profile.parent_email) && (
            <Grid item xs={12}>
              <Card variant="outlined" sx={{ bgcolor: '#f8f9fa' }}>
                <CardContent>
                  <Typography variant="subtitle2" color="text.secondary" gutterBottom>Contact Information (Coaches Only)</Typography>
                  {profile.phone && <Typography><strong>Player Phone:</strong> {profile.phone}</Typography>}
                  {profile.parent_name && <Typography><strong>Parent:</strong> {profile.parent_name}</Typography>}
                  {profile.parent_phone && <Typography><strong>Parent Phone:</strong> {profile.parent_phone}</Typography>}
                  {profile.parent_email && <Typography><strong>Parent Email:</strong> {profile.parent_email}</Typography>}
                </CardContent>
              </Card>
            </Grid>
          )}
        </Grid>
      )}

      {/* Highlight Links */}
      <Box>
        <Typography variant="h6" gutterBottom sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
          <VideoLibraryIcon /> Highlight Film
        </Typography>
        <List>
          {profile.highlightLinks.map((link) => (
            <ListItem key={link.id} disableGutters>
              <ListItemText
                primary={<a href={link.url} target="_blank" rel="noopener noreferrer">{link.label || link.url}</a>}
              />
            </ListItem>
          ))}
        </List>
        {profile.isOwner && !profile.exists && (
          <Typography variant="body2" color="text.secondary">Save your profile before adding film links.</Typography>
        )}
        {profile.isOwner && profile.exists && (
          <Box sx={{ display: 'flex', gap: 1, mt: 1 }}>
            <TextField size="small" label="Video URL (YouTube, Hudl, etc.)" value={newLink.url}
              onChange={(e) => setNewLink((l) => ({ ...l, url: e.target.value }))} sx={{ flex: 2 }} />
            <TextField size="small" label="Label (optional)" value={newLink.label}
              onChange={(e) => setNewLink((l) => ({ ...l, label: e.target.value }))} sx={{ flex: 1 }} />
            <Button variant="outlined" startIcon={<AddIcon />} onClick={addLink}>Add</Button>
          </Box>
        )}
      </Box>
    </Container>
  );
}
