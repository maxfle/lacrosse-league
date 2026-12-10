import { isAxiosError } from 'axios';

export function errorMessage(err: unknown, fallback: string): string {
  return (isAxiosError<{ error?: string }>(err) && err.response?.data?.error) || fallback;
}
