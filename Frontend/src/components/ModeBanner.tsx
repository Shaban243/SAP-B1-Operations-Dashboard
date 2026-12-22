import { FlaskConical, PlugZap } from 'lucide-react';
import { useAppMode } from '../lib/appMode';

/** Slim strip above every page: says when the numbers are sample data, or that the backend is not running. */
export default function ModeBanner() {
  const mode = useAppMode();
  if (mode === 'sample') {
    return (
      <p className="flex items-center justify-center gap-2 bg-brand-50 px-4 py-1.5 text-xs font-medium text-brand-700">
        <FlaskConical size={14} /> Sample data: all companies and figures are made up. No SAP system is connected.
      </p>
    );
  }
  if (mode === 'offline') {
    return (
      <p className="flex items-center justify-center gap-2 bg-rose-50 px-4 py-1.5 text-xs font-medium text-accent-rose">
        <PlugZap size={14} /> The backend is not running. Start it with "npm run start:dev" in the Backend folder, then reload this page.
      </p>
    );
  }
  return null;
}
