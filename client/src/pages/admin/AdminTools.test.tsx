import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import api from '../../api/axios';
import ArticlesManager from './ArticlesManager';
import PromoteUsers from './PromoteUsers';
import LeaguesManager from './LeaguesManager';
import AdminDashboard from './AdminDashboard';
import { useAuthStore } from '../../store/authStore';

vi.mock('../../api/axios', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn(), delete: vi.fn() },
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

  describe('existing articles', () => {
    const article = { id: 'a1', title: 'Opening day', body: 'Text', image_url: null, status: 'published', published_at: '2026-03-01', author_name: 'Pat Admin' };

    it('unpublishes an article', async () => {
      vi.mocked(api.get).mockResolvedValue({ data: [article] });
      vi.mocked(api.post).mockResolvedValue({ data: { ...article, status: 'draft' } });
      render(<ArticlesManager />);

      fireEvent.click(await screen.findByRole('button', { name: /unpublish/i }));

      await waitFor(() => expect(api.post).toHaveBeenCalledWith('/articles/a1/published', { published: false }));
      expect(await screen.findByText('Unpublished')).toBeTruthy();
    });

    it('edits an article and saves the change', async () => {
      vi.mocked(api.get).mockResolvedValue({ data: [article] });
      vi.mocked(api.patch).mockResolvedValue({ data: { ...article, title: 'New title' } });
      render(<ArticlesManager />);

      fireEvent.click(await screen.findByRole('button', { name: /^edit$/i }));
      type('Title', 'New title');
      fireEvent.click(screen.getByRole('button', { name: /save changes/i }));

      await waitFor(() => expect(api.patch).toHaveBeenCalledWith('/articles/a1', expect.objectContaining({ title: 'New title' })));
    });

    it('deletes an article only after confirming', async () => {
      vi.mocked(api.get).mockResolvedValue({ data: [article] });
      vi.mocked(api.delete).mockResolvedValue({ data: {} });
      const confirm = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
      render(<ArticlesManager />);

      fireEvent.click(await screen.findByRole('button', { name: /delete/i }));
      expect(api.delete).not.toHaveBeenCalled();
      fireEvent.click(screen.getByRole('button', { name: /delete/i }));

      await waitFor(() => expect(api.delete).toHaveBeenCalledWith('/articles/a1'));
      confirm.mockRestore();
    });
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

describe('pending team approvals', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('approves a requested team', async () => {
    vi.mocked(api.get).mockImplementation(async (url) => ({
      data: url === '/admin/team-requests'
        ? [{ id: 'r1', school_name: 'Mesa High', city: 'Mesa', conference_name: 'Upper Conference', season_year: 2027, requester_name: 'Casey Coach', requester_email: 'c@x.com' }]
        : [],
    }));
    vi.mocked(api.post).mockResolvedValue({ data: { status: 'approved' } });
    render(<AdminDashboard />);

    expect(await screen.findByText(/Mesa High/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /approve team/i }));

    await waitFor(() => expect(api.post).toHaveBeenCalledWith('/admin/team-requests/r1', { approved: true }));
    expect(await screen.findByText(/Team approved/)).toBeTruthy();
  });
});
