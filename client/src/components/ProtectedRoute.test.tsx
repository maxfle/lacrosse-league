import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import ProtectedRoute from './ProtectedRoute';
import { useAuthStore } from '../store/authStore';

const open = () =>
  render(
    <MemoryRouter initialEntries={['/private']}>
      <Routes>
        <Route path="/login" element={<p>login page</p>} />
        <Route path="/private" element={<ProtectedRoute roles={['coach']}><p>secret</p></ProtectedRoute>} />
      </Routes>
    </MemoryRouter>
  );

describe('ProtectedRoute', () => {
  afterEach(cleanup);

  it('waits instead of redirecting while a saved login is still being checked', () => {
    // the state on first render after a page refresh, before fetchMe has started
    useAuthStore.setState({ token: 'saved', user: null, isLoading: false });
    open();
    expect(screen.queryByText('login page')).toBeNull();
    expect(screen.getByRole('progressbar')).toBeTruthy();
  });

  it('redirects a visitor with no login', () => {
    useAuthStore.setState({ token: null, user: null, isLoading: false });
    open();
    expect(screen.getByText('login page')).toBeTruthy();
  });
});
