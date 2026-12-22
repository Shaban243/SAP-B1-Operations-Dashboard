import { Bell, Search } from 'lucide-react';
import { useAuth } from '../lib/auth';

export default function Topbar({ title, subtitle }: { title: string; subtitle?: string }) {
  const { session } = useAuth();

  return (
    <header className="flex items-center justify-between gap-4 border-b border-ink-300/40 bg-surface px-6 py-4">
      <div>
        <h1 className="text-lg font-semibold text-ink-900">{title}</h1>
        {subtitle && <p className="text-sm text-ink-500">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-4">
        <div className="hidden items-center gap-2 rounded-xl bg-surface-muted px-3 py-2 text-ink-500 md:flex">
          <Search size={16} />
          <input
            placeholder="Search"
            className="w-48 bg-transparent text-sm outline-none placeholder:text-ink-500"
          />
        </div>
        <button className="relative rounded-xl p-2 text-ink-500 hover:bg-surface-muted hover:text-ink-900">
          <Bell size={18} />
          <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-accent-rose" />
        </button>
        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-sm font-semibold text-white">
          {session?.username?.slice(0, 2).toUpperCase() ?? 'NA'}
        </div>
      </div>
    </header>
  );
}
