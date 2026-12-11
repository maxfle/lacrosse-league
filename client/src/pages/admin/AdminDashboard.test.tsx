import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { AxiosError, AxiosResponse } from 'axios';
import AdminDashboard from './AdminDashboard';
import api from '../../api/axios';

vi.mock('../../api/axios', () => ({
  default: { get: vi.fn(), post: vi.fn() },
}));

const rejection = (message: string) =>
  new AxiosError('Request failed', '400', undefined, undefined, { data: { error: message } } as AxiosResponse);

describe('AdminDashboard', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('shows the server message when the recruiting banner cannot be saved', async () => {
    vi.mocked(api.get).mockResolvedValue({ data: [] });
    vi.mocked(api.post).mockRejectedValue(rejection('The end date cannot be before the start date'));
    render(<AdminDashboard />);

    fireEvent.click(await screen.findByRole('tab', { name: /recruiting period/i }));
    fireEvent.click(screen.getByRole('button', { name: /save banner/i }));

    expect(await screen.findByText('The end date cannot be before the start date')).toBeTruthy();
    expect(screen.queryByText('Saved successfully.')).toBeNull();
  });
});
