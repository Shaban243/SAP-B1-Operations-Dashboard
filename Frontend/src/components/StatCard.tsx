import type { LucideIcon } from 'lucide-react';
import { ArrowDownRight, ArrowUpRight } from 'lucide-react';

interface StatCardProps {
  label: string;
  value: string;
  icon: LucideIcon;
  tint?: 'brand' | 'teal' | 'purple' | 'amber' | 'rose' | 'green';
  delta?: { direction: 'up' | 'down'; label: string };
  dark?: boolean;
}

const TINTS: Record<NonNullable<StatCardProps['tint']>, string> = {
  brand: 'bg-brand-50 text-brand-600',
  teal: 'bg-teal-50 text-accent-teal',
  purple: 'bg-violet-50 text-accent-purple',
  amber: 'bg-amber-50 text-accent-amber',
  rose: 'bg-rose-50 text-accent-rose',
  green: 'bg-emerald-50 text-accent-green',
};

export default function StatCard({ label, value, icon: Icon, tint = 'brand', delta, dark }: StatCardProps) {
  return (
    <div className={`card p-5 ${dark ? '!border-white/5 !bg-surface-darkCard' : ''}`}>
      <div className="flex items-start justify-between">
        <p className={`text-sm font-medium ${dark ? 'text-white/60' : 'text-ink-500'}`}>{label}</p>
        <div className={`flex h-9 w-9 items-center justify-center rounded-xl ${TINTS[tint]}`}>
          <Icon size={18} />
        </div>
      </div>
      <p className={`mt-3 text-2xl font-semibold ${dark ? 'text-white' : 'text-ink-900'}`}>{value}</p>
      {delta && (
        <p
          className={`mt-2 flex items-center gap-1 text-xs font-medium ${
            delta.direction === 'up' ? 'text-accent-green' : 'text-accent-rose'
          }`}
        >
          {delta.direction === 'up' ? <ArrowUpRight size={14} /> : <ArrowDownRight size={14} />}
          {delta.label}
        </p>
      )}
    </div>
  );
}
