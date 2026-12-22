import type { ReactNode } from 'react';
import { Info } from 'lucide-react';

export function SampleBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-accent-amber">
      <span className="h-1.5 w-1.5 rounded-full bg-accent-amber" />
      Static sample
    </span>
  );
}

export function SampleNotice({ children }: { children: ReactNode }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50/60 px-4 py-3 text-sm text-ink-700">
      <Info size={18} className="mt-0.5 shrink-0 text-accent-amber" />
      <p>{children}</p>
    </div>
  );
}
