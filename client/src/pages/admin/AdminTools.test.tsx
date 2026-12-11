import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import api from '../../api/axios';
import ArticlesManager from './ArticlesManager';
import PromoteUsers from './PromoteUsers';
import LeaguesManager from './LeaguesManager';
import AdminDashboard from './AdminDashboard';
import { useAuthStore } from '../../store/authStore';

vi.mock('../../api/axios', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

const type = (label: RegExp | string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('admin tools', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
    useAuthStore.setState({ user: null });
  });

  it('publishes an article', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [] });
    vi.mocked(api.post).mockResolvedValue({ data: { id: 'a1', title: 'Opening day', published_at: '2026-03-01' } });
    render(<ArticlesManager />);

    type('Title', 'Opening day');
    type('Body', 'The season starts Friday.');
    fireEvent.click(screen.getByRole('button', { name: /publish/i }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/articles', expect.objectContaining({ title: 'Opening day', body: 'The season starts Friday.' }))
    );
    expect(await screen.findByText('Published.')).toBeTruthy();
  });

  it('searches for a user and promotes them', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [{ id: 'u1', email: 'c@example.com', first_name: 'Casey', last_name: 'Coach', role: 'coach' }] });
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    render(<PromoteUsers />);

    type(/search/i, 'casey');
    fireEvent.click(screen.getByRole('button', { name: /search/i }));
    fireEvent.click(await screen.findByRole('button', { name: /make admin/i }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/promote', { userId: 'u1' }));
    expect(await screen.findByText(/Casey Coach is now an admin/)).toBeTruthy();
  });

  it('adds a conference to a league', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [{ id: 'l1', name: 'Arizona League', sport: 'boys_lacrosse', state: 'AZ', conferences: [] }] });
    vi.mocked(api.post).mockResolvedValue({ data: {} });
    render(<LeaguesManager canCreateLeague={false} />);

    await screen.findByText('Arizona League');
    type('Conference name', 'Upper');
    fireEvent.click(screen.getByRole('button', { name: /add conference/i }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/leagues/l1/conferences', expect.objectContaining({ name: 'Upper', level: 'varsity' }))
    );
    expect(screen.queryByRole('button', { name: /create league/i })).toBeNull();
  });

  it('shows the promote tab only to super admins', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [] });
    useAuthStore.setState({ user: { id: '1', email: 'a@x.com', firstName: 'A', lastName: 'B', role: 'admin' } });
    render(<AdminDashboard />);
    expect(screen.queryByRole('tab', { name: /promote/i })).toBeNull();
    cleanup();

    useAuthStore.setState({ user: { id: '1', email: 'a@x.com', firstName: 'A', lastName: 'B', role: 'super_admin' } });
    render(<AdminDashboard />);
    expect(screen.getByRole('tab', { name: /promote/i })).toBeTruthy();
  });
});
