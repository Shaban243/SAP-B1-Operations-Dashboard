import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { backendApi } from './api';

/** 'sample' = sample data, 'live' = connected to SAP, 'offline' = backend not running, null = still checking. */
export type AppMode = 'sample' | 'live' | 'offline' | null;

const ModeContext = createContext<AppMode>(null);

export function ModeProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<AppMode>(null);

  useEffect(() => {
    let timer: number | undefined;
    let stopped = false;
    const check = () =>
      backendApi
        .health()
        .then((h) => { if (!stopped) setMode(h.sampleData ? 'sample' : 'live'); })
        .catch(() => {
          if (stopped) return;
          setMode('offline');
          timer = window.setTimeout(check, 3000); // the backend may still be starting
        });
    void check();
    return () => { stopped = true; window.clearTimeout(timer); };
  }, []);

  return <ModeContext.Provider value={mode}>{children}</ModeContext.Provider>;
}

export const useAppMode = () => useContext(ModeContext);
export const useSampleData = () => useContext(ModeContext) === 'sample';
