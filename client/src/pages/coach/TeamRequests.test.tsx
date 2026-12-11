import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import api from '../../api/axios';
import TeamRequests from './TeamRequests';

vi.mock('../../api/axios', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const leagues = [{ id: 'l1', name: 'AZ', conferences: [{ id: 'c1', name: 'Upper Conference', level: 'varsity' }] }];

const load = (mine: object[]) => {
  vi.mocked(api.get).mockImplementation(async (url) => ({ data: url === '/leagues' ? leagues : mine }));
};

describe('TeamRequests', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('sends a request for a team and shows it as waiting for approval', async () => {
    load([]);
    vi.mocked(api.post).mockResolvedValue({
      data: { id: 'r1', school_name: 'Mesa High', conference_name: 'Upper Conference', season_year: 2027, status: 'pending' },
    });
    render(<TeamRequests />);

    fireEvent.change(await screen.findByLabelText('School name'), { target: { value: 'Mesa High' } });
    fireEvent.mouseDown(screen.getByLabelText('Conference'));
    fireEvent.click(await screen.findByRole('option', { name: /upper conference/i }));
    fireEvent.click(screen.getByRole('button', { name: /request team/i }));

    await waitFor(() =>
      expect(api.post).toHaveBeenCalledWith('/teams/requests', expect.objectContaining({ schoolName: 'Mesa High', conferenceId: 'c1' }))
    );
    expect(await screen.findByText(/waiting for approval/i)).toBeTruthy();
  });

  it('lists earlier requests with their status', async () => {
    load([{ id: 'r0', school_name: 'Old School', conference_name: 'Upper Conference', season_year: 2026, status: 'rejected' }]);
    render(<TeamRequests />);
    expect(await screen.findByText(/Old School/)).toBeTruthy();
    expect(screen.getByText(/not approved/i)).toBeTruthy();
  });
});
