'use client';
import { useQuery } from '@tanstack/react-query';
import { createContext, useContext } from 'react';
import { api } from '@/lib/api';
import type { Me } from '@/lib/types';

const SessionContext = createContext<Me | null>(null);

export function useMeQuery() {
  return useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/auth/me'), staleTime: 60_000 });
}

export function SessionProvider({ me, children }: { me: Me; children: React.ReactNode }) {
  return <SessionContext.Provider value={me}>{children}</SessionContext.Provider>;
}

/** The signed-in staff user. Only usable inside the app shell. */
export function useMe(): Me {
  const me = useContext(SessionContext);
  if (!me) throw new Error('useMe must be used inside SessionProvider');
  return me;
}

/** Permission check for hiding buttons and menu items. The API enforces the same rules. */
export function useCan() {
  const me = useMe();
  return (...permissions: string[]) => permissions.every((p) => me.permissions.includes(p));
}

export const avatarUrl = (fileId?: string | null) => (fileId ? `/api/files/${fileId}/content` : null);
