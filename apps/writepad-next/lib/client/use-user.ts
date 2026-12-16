'use client';
import { useEffect, useState } from 'react';
import { api, ApiError } from './api';

export interface Me { id: string; via: string; devAuth: boolean }

/** `undefined` = loading, `null` = signed out. */
export function useUser(): Me | null | undefined {
  const [me, setMe] = useState<Me | null | undefined>(undefined);
  useEffect(() => {
    api<Me>('GET', '/api/me').then(setMe, (e) => setMe(e instanceof ApiError && e.status === 401 ? null : null));
  }, []);
  return me;
}

export async function signOut() {
  await api('POST', '/api/auth/logout');
  window.location.href = '/login';
}
