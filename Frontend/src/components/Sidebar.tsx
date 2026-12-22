import { NavLink } from 'react-router-dom';
import {
  Users,
  Truck,
  LineChart,
  ShoppingBag,
  Boxes,
  Wallet,
  Factory,
  LogOut,
  Sparkles,
  MessageCircle,
  Mail,
} from 'lucide-react';
import { useAuth } from '../lib/auth';
import { APP_INITIALS, APP_NAME } from '../lib/brand';

const NAV_ITEMS = [
  { to: '/app/customers', label: 'Customer', icon: Users },
  { to: '/app/vendors', label: 'Vendor', icon: Truck },
  { to: '/app/sales', label: 'Sales', icon: LineChart },
  { to: '/app/purchase', label: 'Purchase', icon: ShoppingBag },
  { to: '/app/inventory', label: 'Inventory', icon: Boxes },
  { to: '/app/finance', label: 'Finance', icon: Wallet },
  { to: '/app/production', label: 'Production', icon: Factory },
];

export default function Sidebar() {
  const { session, signOut } = useAuth();

  return (
    <aside className="flex h-screen w-64 shrink-0 flex-col border-r border-ink-300/40 bg-surface">
      <div className="flex items-center gap-3 px-5 py-5">
        <div className="shrink-0 flex h-9 w-9 items-center justify-center rounded-xl bg-brand-600 text-sm font-bold text-white">
          {APP_INITIALS}
        </div>
        <div className="leading-tight">
          <p className="text-sm font-semibold text-ink-900">{APP_NAME}</p>
          <p className="text-xs text-ink-500">Operations Workspace</p>
        </div>
      </div>

      <nav className="thin-scroll flex-1 space-y-1 overflow-y-auto px-3 py-2">
        {NAV_ITEMS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              [
                'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                isActive
                  ? 'bg-brand-50 text-brand-700'
                  : 'text-ink-500 hover:bg-surface-muted hover:text-ink-900',
              ].join(' ')
            }
          >
            {({ isActive }) => (
              <>
                <Icon className={isActive ? 'text-brand-600' : 'text-ink-500 group-hover:text-ink-700'} size={18} />
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </nav>

      <div className="space-y-2 px-3 pb-3">
        <NavLink
          to="/app/email"
          className={({ isActive }) =>
            [
              'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all',
              isActive
                ? 'bg-sky-600 text-white shadow-card'
                : 'border border-sky-500/40 bg-sky-500/10 text-sky-700 hover:border-sky-500 hover:shadow-card',
            ].join(' ')
          }
        >
          {({ isActive }) => (
            <>
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                  isActive ? 'bg-white/20 text-white' : 'bg-sky-600 text-white'
                }`}
              >
                <Mail size={15} />
              </span>
              <span className="flex-1">Email Sync</span>
            </>
          )}
        </NavLink>
        <NavLink
          to="/app/whatsapp"
          className={({ isActive }) =>
            [
              'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all',
              isActive
                ? 'bg-[#25D366] text-white shadow-card'
                : 'border border-[#25D366]/40 bg-[#25D366]/10 text-[#128C7E] hover:border-[#25D366] hover:shadow-card',
            ].join(' ')
          }
        >
          {({ isActive }) => (
            <>
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                  isActive ? 'bg-white/20 text-white' : 'bg-[#25D366] text-white'
                }`}
              >
                <MessageCircle size={15} />
              </span>
              <span className="flex-1">Whatsapp Sync</span>
            </>
          )}
        </NavLink>
        <NavLink
          to="/app/assistant"
          className={({ isActive }) =>
            [
              'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-all',
              isActive
                ? 'bg-gradient-to-r from-brand-600 to-accent-purple text-white shadow-card'
                : 'border border-brand-200 bg-brand-50 text-brand-700 hover:border-brand-400 hover:shadow-card',
            ].join(' ')
          }
        >
          {({ isActive }) => (
            <>
              <span
                className={`flex h-7 w-7 items-center justify-center rounded-lg ${
                  isActive ? 'bg-white/20 text-white' : 'bg-gradient-to-br from-brand-500 to-accent-purple text-white'
                }`}
              >
                <Sparkles size={15} />
              </span>
              <span className="flex-1">AI Assistant</span>
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${isActive ? 'bg-white/20 text-white' : 'bg-brand-600 text-white'}`}>
                AI
              </span>
            </>
          )}
        </NavLink>
      </div>

      <div className="border-t border-ink-300/40 p-4">
        <div className="mb-3 flex items-center gap-3 rounded-xl bg-surface-muted px-3 py-2.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 text-xs font-semibold text-brand-700">
            {session?.username?.slice(0, 2).toUpperCase() ?? 'NA'}
          </div>
          <div className="min-w-0 leading-tight">
            <p className="truncate text-sm font-medium text-ink-900">{session?.username ?? 'Unknown user'}</p>
            <p className="truncate text-xs text-ink-500">{session?.companyDb ?? '-'}</p>
          </div>
        </div>
        <button
          onClick={signOut}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-ink-300/50 px-3 py-2 text-sm font-medium text-ink-500 transition-colors hover:border-accent-rose/40 hover:text-accent-rose"
        >
          <LogOut size={16} />
          Sign out
        </button>
      </div>
    </aside>
  );
}
