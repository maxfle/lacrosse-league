import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import CoachDashboard from './CoachDashboard';
import api from '../../api/axios';

vi.mock('../../api/axios', () => ({
  default: { get: vi.fn(), post: vi.fn(), patch: vi.fn() },
}));

const team = { id: 't1', school_name: 'Test School', season_year: 2026, conference_id: 'c1', conference_name: 'Upper' };
const player = {
  id: 'p1', first_name: 'Alex', last_name: 'Sample', jersey_number: '1', position: 'attack',
  grad_year: 2027, email: 'alex@example.com', email_requested: true, email_approved: false,
};

describe('CoachDashboard', () => {
  beforeEach(() => {
    vi.mocked(api.get).mockImplementation(async (url) => {
      if (url === '/teams/mine') return { data: [team] };
      if (url === '/teams/t1/managed-roster') return { data: [player] };
      return { data: [] };
    });
    vi.mocked(api.post).mockResolvedValue({ data: { imported: 1, inviteFailures: [] } });
    vi.mocked(api.patch).mockResolvedValue({ data: {} });
    render(<MemoryRouter><CoachDashboard /></MemoryRouter>);
  });
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it("shows the coach's own team roster", async () => {
    expect(await screen.findByText('Alex Sample')).toBeTruthy();
  });

  it('uploads a roster for that team', async () => {
    await screen.findByText('Alex Sample');
    const file = new File(['first_name\n'], 'roster.csv', { type: 'text/csv' });

    fireEvent.change(screen.getByTestId('roster-file'), { target: { files: [file] } });

    expect(await screen.findByText(/imported 1 player/i)).toBeTruthy();
    const [url, form] = vi.mocked(api.post).mock.calls[0];
    expect(url).toBe('/players/csv-upload');
    expect((form as FormData).get('teamId')).toBe('t1');
  });

  it('lets the coach approve a requested email', async () => {
    await screen.findByText('Alex Sample');

    fireEvent.click(screen.getByRole('checkbox', { name: /approve email for alex sample/i }));

    await waitFor(() =>
      expect(api.patch).toHaveBeenCalledWith('/players/p1/email-approval', { approved: true })
    );
  });
});
