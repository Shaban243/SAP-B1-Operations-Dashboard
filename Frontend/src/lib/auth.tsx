import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export interface Session {
  username: string;
  companyDb: string;
  role: 'MANAGEMENT' | 'SALES' | 'FINANCE' | 'INVENTORY';
  signedInAt: string;
}

interface AuthContextValue {
  session: Session | null;
  isAuthenticated: boolean;
  signIn: (input: { username: string; companyDb: string; role: Session['role'] }) => void;
  signOut: () => void;
}

const STORAGE_KEY = 'opsdashboard.session';

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as Session) : null;
  });

  useEffect(() => {
    if (session) {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    } else {
      window.sessionStorage.removeItem(STORAGE_KEY);
    }
  }, [session]);

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      isAuthenticated: Boolean(session),
      signIn: ({ username, companyDb, role }) =>
        setSession({ username, companyDb, role, signedInAt: new Date().toISOString() }),
      signOut: () => setSession(null),
    }),
    [session],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within an AuthProvider');
  return ctx;
}
