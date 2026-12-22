import { useEffect, useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlarmClock, Banknote, ClipboardList, PackageCheck, PackageOpen, RefreshCw, Search, ShoppingBag } from 'lucide-react';
import Topbar from '../../components/Topbar';
import DataTable, { type Column } from '../../components/DataTable';
import { DEFAULT_FROM, TODAY } from '../../lib/dates';
import { SampleNotice } from '../../components/SampleNotice';
import { backendApi, type GrpoStatus, type PurchaseOrderStatus, type SapGrpo, type SapPurchaseOrder } from '../../lib/api';
import { formatCurrency, formatDate, formatNumber } from '../../lib/format';
 
/* ------------------------------------------------------------------ */
/* Error handling (same rules as the Customers and Vendors tabs)       */
/* ------------------------------------------------------------------ */
 
function describeError(err: any, what = 'purchase orders'): string {
  const status: number | undefined = err?.response?.status;
  const raw = err?.response?.data?.message ?? err?.message ?? `Failed to load ${what}`;
  const msg = Array.isArray(raw) ? raw.join(', ') : String(raw);
 
  if (!err?.response) {
    return `${msg}. Cannot reach the backend. Check that it is running and that VITE_API_BASE_URL is correct.`;
  }
  if (status === 404) {
    return `${msg} (404). The backend has no route for ${what}. Check that it is up to date and restart it.`;
  }
  if (status === 401 || status === 403) {
    return `${msg} (${status}). VITE_DEV_BEARER_TOKEN does not match DEV_BEARER_TOKEN in the backend .env, or DEV_USER_ROLE cannot read purchasing.`;
  }
  if (status === 502) {
    return `${msg}. SAP rejected the request; the reason is shown above and in the backend terminal.`;
  }
  if (status && status >= 500) {
    return `${msg} (${status}). The backend could not read ${what} from SAP. Check the backend terminal for the SAP error (certificate, login or network).`;
  }
  return `${msg}${status ? ` (${status})` : ''}.`;
}
 
/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */
 
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
 
const STATUS_ORDER: PurchaseOrderStatus[] = ['Open', 'Overdue', 'Closed', 'Cancelled'];
 
const STATUS_COLOR: Record<PurchaseOrderStatus, string> = {
  Open: '#4f46e5',
  Overdue: '#f59e0b',
  Closed: '#22c55e',
  Cancelled: '#f43f5e',
};
 
const STATUS_STYLE: Record<PurchaseOrderStatus, string> = {
  Open: 'bg-blue-50 text-blue-700',
  Overdue: 'bg-amber-50 text-accent-amber',
  Closed: 'bg-emerald-50 text-accent-green',
  Cancelled: 'bg-rose-50 text-accent-rose',
};
 
const SHARE_COLORS = ['#4f46e5', '#14b8a6', '#f59e0b', '#8b5cf6', '#f43f5e'];
const OTHER_COLOR = '#cbd5e1';
 
const GRPO_STATUS_STYLE: Record<GrpoStatus, string> = {
  Overdue: 'bg-rose-50 text-accent-rose',
  'Not Invoiced': 'bg-amber-50 text-accent-amber',
};
 
const PAGE = 200;
 
 
/** Older backends do not send Status; work it out the same way the backend does. */
function statusOf(po: SapPurchaseOrder): PurchaseOrderStatus {
  if (po.Status && STATUS_ORDER.includes(po.Status)) return po.Status;
  const c = String(po.Canceled ?? po.Cancelled ?? '').toLowerCase();
  if (c === 'tyes' || c === 'yes' || c === 'true') return 'Cancelled';
  if (String(po.DocumentStatus ?? '').toLowerCase().includes('close')) return 'Closed';
  const due = String(po.DocDueDate ?? '').slice(0, 10);
  return due && due < TODAY ? 'Overdue' : 'Open';
}
 
/** Most common DocCurrency in the loaded orders (SAP local currency, e.g. PKR). */
function dominantCurrency(orders: SapPurchaseOrder[]): { code: string; mixed: boolean } {
  const counts = new Map<string, number>();
  for (const po of orders) {
    const c = String(po.DocCurrency ?? '').trim();
    if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  if (counts.size === 0) return { code: 'PKR', mixed: false };
  const [code] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return { code, mixed: counts.size > 1 };
}
 
/** Axis labels: 1.2M, 850K, 0. */
function compactAmount(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${(v / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
  if (abs >= 1_000) return `${(v / 1_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}K`;
  return String(Math.round(v));
}
 
/** Older backends may not send Status/DaysOverdue; work them out from DocDueDate. */
function grpoDays(g: SapGrpo): number {
  if (typeof g.DaysOverdue === 'number') return g.DaysOverdue;
  const due = String(g.DocDueDate ?? '').slice(0, 10);
  if (!due) return 0;
  const days = Math.round((Date.parse(`${TODAY}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000);
  return days > 0 ? days : 0;
}
 
interface GrpoRow extends SapGrpo {
  status: GrpoStatus;
  days: number;
  amount: number;
}
 
interface PoRow extends SapPurchaseOrder {
  status: PurchaseOrderStatus;
  amount: number;
}
 
/* ------------------------------------------------------------------ */
/* Small presentational pieces                                         */
/* ------------------------------------------------------------------ */
 
type Tint = 'brand' | 'purple' | 'green' | 'amber';
 
const KPI_TINTS: Record<Tint, { icon: string; bar: string }> = {
  brand: { icon: 'bg-brand-50 text-brand-600', bar: 'bg-brand-600' },
  purple: { icon: 'bg-violet-50 text-accent-purple', bar: 'bg-accent-purple' },
  green: { icon: 'bg-emerald-50 text-accent-green', bar: 'bg-accent-green' },
  amber: { icon: 'bg-amber-50 text-accent-amber', bar: 'bg-accent-amber' },
};
 
function KpiCard({
  label,
  value,
  icon: Icon,
  tint,
  progress,
  footnote,
}: {
  label: string;
  value: string;
  icon: typeof ShoppingBag;
  tint: Tint;
  progress: number; // 0..1
  footnote: string;
}) {
  const t = KPI_TINTS[tint];
  return (
    <div className="card p-5">
      <div className="flex items-center gap-4">
        <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${t.icon}`}>
          <Icon size={22} />
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-ink-900">{label}</p>
          <p className="truncate text-xl font-semibold text-ink-700">{value}</p>
        </div>
      </div>
      <div className="mt-4 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted ring-1 ring-ink-300/30">
        <div className={`h-full rounded-full ${t.bar}`} style={{ width: `${Math.max(0, Math.min(1, progress)) * 100}%` }} />
      </div>
      <p className="mt-2 text-xs text-ink-500">{footnote}</p>
    </div>
  );
}
 
function Figure({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div>
      <p className="text-xs font-medium text-ink-500">{label}</p>
      <p className="text-xl font-bold" style={{ color }}>
        {value}
      </p>
    </div>
  );
}
 
/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */
 
export default function PurchaseTab() {
  const [from, setFrom] = useState(DEFAULT_FROM);
  const [to, setTo] = useState(TODAY);
  const [range, setRange] = useState({ from: DEFAULT_FROM, to: TODAY });
  const [reloadKey, setReloadKey] = useState(0);
 
  // Purchase orders (live SAP PurchaseOrders) for the selected range
  const [orders, setOrders] = useState<SapPurchaseOrder[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
 
  // Open GRPOs (live SAP PurchaseDeliveryNotes not yet fully invoiced) — all dates, loaded independently
  const [grpos, setGrpos] = useState<SapGrpo[]>([]);
  const [grpoTruncated, setGrpoTruncated] = useState(false);
  const [grpoLoading, setGrpoLoading] = useState(true);
  const [grpoError, setGrpoError] = useState<string | null>(null);
  const [grpoQuery, setGrpoQuery] = useState('');
  const [grpoFilter, setGrpoFilter] = useState<GrpoStatus | 'All'>('All');
  const [grpoShown, setGrpoShown] = useState(PAGE);
 
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<PurchaseOrderStatus | 'All'>('All');
  const [shown, setShown] = useState(PAGE);
 
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    backendApi
      .purchaseOrders(range.from, range.to, 5000)
      .then((res) => {
        if (cancelled) return;
        setOrders(res?.items ?? []);
        setTruncated(Boolean(res?.truncated));
      })
      .catch((err) => {
        if (!cancelled) {
          setOrders([]);
          setError(describeError(err));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range, reloadKey]);
 
  useEffect(() => {
    let cancelled = false;
    setGrpoLoading(true);
    setGrpoError(null);
    backendApi
      .openGrpos(5000)
      .then((res) => {
        if (cancelled) return;
        setGrpos(res?.items ?? []);
        setGrpoTruncated(Boolean(res?.truncated));
      })
      .catch((err) => {
        if (!cancelled) {
          setGrpos([]);
          setGrpoError(describeError(err, 'open GRPOs'));
        }
      })
      .finally(() => {
        if (!cancelled) setGrpoLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);
 
  /* ---------------- Derived analytics ---------------- */
 
  const currency = useMemo(() => dominantCurrency(orders.length ? orders : (grpos as unknown as SapPurchaseOrder[])), [orders, grpos]);
  // Amounts in millions, e.g. "PKR 12.3M"; under 1M shown in thousands, e.g. "PKR 850K".
  const money = (v: number) => {
    const abs = Math.abs(v);
    if (abs >= 1_000_000) {
      return `${currency.code} ${(v / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
    }
    if (abs >= 1_000) {
      return `${currency.code} ${(v / 1_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}K`;
    }
    return formatCurrency(v, currency.code);
  };
 
  const rows: PoRow[] = useMemo(
    () => orders.map((po) => ({ ...po, status: statusOf(po), amount: Number(po.DocTotal) || 0 })),
    [orders],
  );
 
  const totals = useMemo(() => {
    const byStatus: Record<PurchaseOrderStatus, { count: number; value: number }> = {
      Open: { count: 0, value: 0 },
      Overdue: { count: 0, value: 0 },
      Closed: { count: 0, value: 0 },
      Cancelled: { count: 0, value: 0 },
    };
    for (const r of rows) {
      byStatus[r.status].count++;
      byStatus[r.status].value += r.amount;
    }
    const activeCount = rows.length - byStatus.Cancelled.count;
    const ordered = byStatus.Open.value + byStatus.Overdue.value + byStatus.Closed.value;
    const openValue = byStatus.Open.value + byStatus.Overdue.value;
    const openCount = byStatus.Open.count + byStatus.Overdue.count;
    return {
      byStatus,
      activeCount,
      ordered,
      openValue,
      openCount,
      avg: activeCount ? ordered / activeCount : 0,
    };
  }, [rows]);
 
  const monthly = useMemo(() => {
    const buckets = new Map<string, { month: string; open: number; closed: number; cancelled: number }>();
    for (const r of rows) {
      const d = new Date(r.DocDate);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth()).padStart(2, '0')}`;
      const b = buckets.get(key) ?? {
        month: `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`,
        open: 0,
        closed: 0,
        cancelled: 0,
      };
      if (r.status === 'Cancelled') b.cancelled += r.amount;
      else if (r.status === 'Closed') b.closed += r.amount;
      else b.open += r.amount;
      buckets.set(key, b);
    }
    return [...buckets.entries()].sort(([a], [b]) => (a > b ? 1 : -1)).map(([, v]) => v);
  }, [rows]);
 
  // Vendors ranked by PO value (cancelled orders excluded)
  const vendorTotals = useMemo(() => {
    const map = new Map<string, { code: string; name: string; value: number; count: number }>();
    for (const r of rows) {
      if (r.status === 'Cancelled') continue;
      const code = String(r.CardCode ?? '');
      const cur = map.get(code) ?? { code, name: String(r.CardName ?? code), value: 0, count: 0 };
      cur.value += r.amount;
      cur.count++;
      map.set(code, cur);
    }
    return [...map.values()].sort((a, b) => b.value - a.value);
  }, [rows]);
 
  const share = useMemo(() => {
    const top = vendorTotals.slice(0, 5).map((v, i) => ({ name: v.name, code: v.code, value: v.value, color: SHARE_COLORS[i] }));
    const other = vendorTotals.slice(5).reduce((s, v) => s + v.value, 0);
    const slices = other > 0 ? [...top, { name: 'Other', code: 'Other', value: other, color: OTHER_COLOR }] : top;
    return slices.filter((s) => s.value > 0);
  }, [vendorTotals]);
  const shareTotal = share.reduce((s, d) => s + d.value, 0) || 1;
 
  const topVendors = useMemo(
    () =>
      vendorTotals.slice(0, 10).map((v) => ({
        name: v.name.length > 26 ? `${v.name.slice(0, 25)}…` : v.name,
        fullName: v.name,
        value: v.value,
        count: v.count,
      })),
    [vendorTotals],
  );
 
  const grpoRows: GrpoRow[] = useMemo(
    () =>
      grpos
        .map((g) => {
          const days = grpoDays(g);
          const status: GrpoStatus = g.Status === 'Overdue' || g.Status === 'Not Invoiced' ? g.Status : days > 0 ? 'Overdue' : 'Not Invoiced';
          return { ...g, status, days, amount: Number(g.DocTotal) || 0 };
        })
        .sort((a, b) => b.days - a.days || b.amount - a.amount),
    [grpos],
  );
 
  const grpoTotals = useMemo(() => {
    let openValue = 0;
    let overdueValue = 0;
    let overdueCount = 0;
    let oldest = 0;
    for (const g of grpoRows) {
      openValue += g.amount;
      if (g.status === 'Overdue') {
        overdueValue += g.amount;
        overdueCount++;
        oldest = Math.max(oldest, g.days);
      }
    }
    return { openCount: grpoRows.length, openValue, overdueValue, overdueCount, oldest };
  }, [grpoRows]);
 
  const grpoFiltered = useMemo(() => {
    const q = grpoQuery.trim().toLowerCase();
    return grpoRows.filter(
      (g) =>
        (grpoFilter === 'All' || g.status === grpoFilter) &&
        (!q || `${g.DocNum ?? ''} ${g.CardCode ?? ''} ${g.CardName ?? ''}`.toLowerCase().includes(q)),
    );
  }, [grpoRows, grpoQuery, grpoFilter]);
 
  useEffect(() => setGrpoShown(PAGE), [grpoQuery, grpoFilter, grpos]);
 
  const grpoColumns: Column<GrpoRow>[] = [
    { header: 'GRPO Number', render: (g) => <span className="font-medium text-ink-900">GRPO-{g.DocNum}</span> },
    { header: 'Receipt Date', render: (g) => formatDate(g.DocDate) },
    {
      header: 'Vendor',
      render: (g) => (
        <div>
          <p className="text-ink-900">{g.CardName}</p>
          <p className="text-xs text-ink-500">{g.CardCode}</p>
        </div>
      ),
    },
    { header: 'Due Date', render: (g) => (g.DocDueDate ? formatDate(g.DocDueDate) : '—') },
    {
      header: 'Days Overdue',
      render: (g) => (g.days > 0 ? <span className="font-semibold text-accent-rose">{formatNumber(g.days)}</span> : '—'),
      className: 'text-right',
    },
    {
      header: 'Status',
      render: (g) => (
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${GRPO_STATUS_STYLE[g.status]}`}>{g.status}</span>
      ),
    },
    {
      header: 'Total',
      render: (g) => <span className="font-semibold text-ink-900">{money(g.amount)}</span>,
      className: 'text-right',
    },
  ];
 
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (statusFilter === 'All' || r.status === statusFilter) &&
        (!q || `${r.DocNum ?? ''} ${r.CardCode ?? ''} ${r.CardName ?? ''}`.toLowerCase().includes(q)),
    );
  }, [rows, query, statusFilter]);
 
  useEffect(() => setShown(PAGE), [query, statusFilter, orders]);
 
  const columns: Column<PoRow>[] = [
    { header: 'PO Number', render: (r) => <span className="font-medium text-ink-900">PO-{r.DocNum}</span> },
    { header: 'PO Date', render: (r) => formatDate(r.DocDate) },
    {
      header: 'Vendor',
      render: (r) => (
        <div>
          <p className="text-ink-900">{r.CardName}</p>
          <p className="text-xs text-ink-500">{r.CardCode}</p>
        </div>
      ),
    },
    {
      header: 'Status',
      render: (r) => (
        <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[r.status]}`}>{r.status}</span>
      ),
    },
    { header: 'Delivery Date', render: (r) => (r.DocDueDate ? formatDate(r.DocDueDate) : '—') },
    {
      header: 'Total',
      render: (r) => <span className="font-semibold text-ink-900">{money(r.amount)}</span>,
      className: 'text-right',
    },
  ];
 
  const kpi = (v: string) => (loading ? '…' : v);
 
  /* ---------------- Render ---------------- */
 
  return (
    <div>
      <Topbar title="Purchase Orders" subtitle="SAP Purchase Order documents" />
 
      <div className="space-y-6 p-6">
        {/* Range controls */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="text-xs font-medium text-ink-500">PO date</span>
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border border-ink-300/50 bg-surface px-2 py-1.5 text-xs text-ink-700 outline-none"
          />
          <span className="text-xs text-ink-500">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border border-ink-300/50 bg-surface px-2 py-1.5 text-xs text-ink-700 outline-none"
          />
          <button
            onClick={() => setRange({ from, to })}
            className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-brand-500"
          >
            Apply
          </button>
          <button
            onClick={() => setReloadKey((k) => k + 1)}
            title="Reload from SAP"
            className="rounded-lg border border-ink-300/50 bg-surface p-1.5 text-ink-500 hover:text-ink-900"
          >
            <RefreshCw size={14} className={loading || grpoLoading ? 'animate-spin' : ''} />
          </button>
        </div>
 
        {error && <p className="rounded-xl border border-accent-rose/30 bg-rose-50 p-4 text-sm text-accent-rose">{error}</p>}
 
        {/* KPI row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Purchase Orders"
            value={kpi(formatNumber(totals.activeCount))}
            icon={ClipboardList}
            tint="brand"
            progress={rows.length ? totals.activeCount / rows.length : 0}
            footnote={`${formatNumber(totals.byStatus.Cancelled.count)} cancelled in range`}
          />
          <KpiCard
            label="Total PO Value"
            value={kpi(money(totals.ordered))}
            icon={Banknote}
            tint="purple"
            progress={1}
            footnote={`Avg. PO ${money(totals.avg)}`}
          />
          <KpiCard
            label="Open PO Value"
            value={kpi(money(totals.openValue))}
            icon={PackageOpen}
            tint="green"
            progress={totals.ordered ? totals.openValue / totals.ordered : 0}
            footnote={`${formatNumber(totals.openCount)} orders not yet closed`}
          />
          <KpiCard
            label="Overdue GRPO"
            value={grpoLoading ? '…' : grpoError ? '—' : money(grpoTotals.overdueValue)}
            icon={AlarmClock}
            tint="amber"
            progress={grpoTotals.openCount ? grpoTotals.overdueCount / grpoTotals.openCount : 0}
            footnote={
              grpoError
                ? 'Could not load GRPOs from SAP'
                : `${formatNumber(grpoTotals.overdueCount)} overdue of ${formatNumber(grpoTotals.openCount)} open GRPOs not invoiced`
            }
          />
        </div>
 
        {/* Analytics row */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="card p-5 xl:col-span-2">
            <div className="mb-4 flex items-center justify-between border-b border-ink-300/30 pb-3">
              <div>
                <p className="text-base font-semibold text-ink-900">Purchase Analytics</p>
                <p className="text-xs text-ink-500">Open, closed and cancelled PO value, by month</p>
              </div>
              <span className="rounded-lg border border-ink-300/50 px-2 py-1 text-xs text-ink-500">Monthly</span>
            </div>
 
            <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
              <Figure label="Total Ordered" value={money(totals.ordered)} color="#3b82f6" />
              <Figure label="Open" value={money(totals.openValue)} color={STATUS_COLOR.Open} />
              <Figure label="Closed" value={money(totals.byStatus.Closed.value)} color={STATUS_COLOR.Closed} />
              <Figure label="Cancelled" value={money(totals.byStatus.Cancelled.value)} color={STATUS_COLOR.Cancelled} />
            </div>
 
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={(v) => compactAmount(Number(v))}
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip formatter={(v: number) => money(v)} />
                  <Legend />
                  <Bar dataKey="open" name="Open" fill={STATUS_COLOR.Open} radius={[6, 6, 0, 0]} maxBarSize={18} />
                  <Bar dataKey="closed" name="Closed" fill={STATUS_COLOR.Closed} radius={[6, 6, 0, 0]} maxBarSize={18} />
                  <Bar dataKey="cancelled" name="Cancelled" fill={STATUS_COLOR.Cancelled} radius={[6, 6, 0, 0]} maxBarSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {!loading && monthly.length === 0 && (
              <p className="pt-2 text-center text-sm text-ink-500">No purchase orders returned for this date range.</p>
            )}
          </div>
 
          <div className="card p-5">
            <div className="mb-2 border-b border-ink-300/30 pb-3">
              <p className="text-base font-semibold text-ink-900">Vendor Share of PO Value</p>
              <p className="text-xs text-ink-500">Top vendors by purchase order value in range</p>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={share} dataKey="value" nameKey="name" innerRadius={62} outerRadius={95} paddingAngle={1}>
                    {share.map((d) => (
                      <Cell key={d.code} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => money(v)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="mt-3 space-y-2">
              {share.map((d) => (
                <li key={d.code} className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-2 text-ink-700">
                    <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ backgroundColor: d.color }} />
                    <span className="truncate" title={d.name}>
                      {d.name}
                    </span>
                  </span>
                  <span className="shrink-0 text-ink-500">
                    {money(d.value)} · {((d.value / shareTotal) * 100).toFixed(1)}%
                  </span>
                </li>
              ))}
            </ul>
            {!loading && share.length === 0 && (
              <p className="pt-2 text-center text-xs text-ink-500">No purchase order data in range.</p>
            )}
          </div>
        </div>
 
        {/* Second analytics row */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="card p-5 xl:col-span-2">
            <div className="mb-4 border-b border-ink-300/30 pb-3">
              <p className="text-base font-semibold text-ink-900">Top 10 Vendors</p>
              <p className="text-xs text-ink-500">Purchase order value per vendor, cancelled orders excluded</p>
            </div>
            <div style={{ height: Math.max(180, topVendors.length * 34) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topVendors} layout="vertical" margin={{ left: 8, right: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis
                    type="number"
                    tickFormatter={(v) => compactAmount(Number(v))}
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={180}
                    tick={{ fontSize: 12, fill: '#334155' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(v: number, _n, item: any) => [`${money(v)} (${item?.payload?.count ?? 0} POs)`, 'PO value']}
                    labelFormatter={(_l, p: any) => p?.[0]?.payload?.fullName ?? ''}
                  />
                  <Bar dataKey="value" name="PO value" fill="#4f46e5" radius={[0, 6, 6, 0]} maxBarSize={18} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
 
          <div className="card p-5">
            <div className="mb-4 border-b border-ink-300/30 pb-3">
              <p className="text-base font-semibold text-ink-900">PO Status</p>
              <p className="text-xs text-ink-500">Orders and value by status</p>
            </div>
            <ul className="space-y-4">
              {STATUS_ORDER.map((s) => {
                const b = totals.byStatus[s];
                const pct = rows.length ? b.count / rows.length : 0;
                return (
                  <li key={s}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 font-medium text-ink-900">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: STATUS_COLOR[s] }} />
                        {s}
                      </span>
                      <span className="text-ink-500">
                        {formatNumber(b.count)} POs · <span className="font-semibold text-ink-900">{money(b.value)}</span>
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-muted ring-1 ring-ink-300/30">
                      <div className="h-full rounded-full" style={{ width: `${pct * 100}%`, backgroundColor: STATUS_COLOR[s] }} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
 
        {(currency.mixed || truncated || grpoTruncated) && (
          <SampleNotice>
            {currency.mixed && <>Purchase orders use more than one currency; totals are shown in {currency.code} without conversion. </>}
            {(truncated || grpoTruncated) && (
              <>SAP returned more rows than the backend page limit (SAP_MAX_PAGES); totals cover the first pages only.</>
            )}
          </SampleNotice>
        )}
 
        {/* Open GRPOs: goods received, not yet invoiced */}
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-base font-semibold text-ink-900">
                <PackageCheck size={18} className="text-brand-600" />
                Open GRPO — Overdue or Not Invoiced
              </p>
              <p className="text-xs text-ink-500">
                Goods receipt POs still open in SAP (not fully copied to an A/P invoice), all dates, oldest overdue first
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex rounded-xl border border-ink-300/50 bg-surface p-1 text-xs">
                {(['All', 'Overdue', 'Not Invoiced'] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setGrpoFilter(s)}
                    className={`rounded-lg px-2.5 py-1 font-medium ${
                      grpoFilter === s ? 'bg-brand-600 text-white' : 'text-ink-500 hover:text-ink-900'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-ink-300/50 bg-surface px-3 py-2">
                <Search size={16} className="text-ink-500" />
                <input
                  value={grpoQuery}
                  onChange={(e) => setGrpoQuery(e.target.value)}
                  placeholder="Search GRPO number or vendor"
                  className="w-56 bg-transparent text-sm outline-none placeholder:text-ink-500"
                />
              </div>
            </div>
          </div>
 
          <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            <Figure label="Open GRPOs" value={formatNumber(grpoTotals.openCount)} color="#4f46e5" />
            <Figure label="Not Invoiced Value" value={money(grpoTotals.openValue)} color={STATUS_COLOR.Overdue} />
            <Figure label="Overdue Value" value={money(grpoTotals.overdueValue)} color={STATUS_COLOR.Cancelled} />
            <Figure
              label="Oldest Overdue"
              value={grpoTotals.oldest ? `${formatNumber(grpoTotals.oldest)} days` : '—'}
              color="#64748b"
            />
          </div>
 
          {grpoLoading && <p className="p-6 text-center text-sm text-ink-500">Loading open GRPOs…</p>}
          {grpoError && !grpoLoading && <p className="p-6 text-center text-sm text-accent-rose">{grpoError}</p>}
          {!grpoLoading && !grpoError && (
            <>
              <DataTable
                columns={grpoColumns}
                rows={grpoFiltered.slice(0, grpoShown)}
                keyField={(g) => String(g.DocEntry)}
                emptyMessage="No open GRPOs: every goods receipt has been invoiced."
              />
              {grpoFiltered.length > grpoShown && (
                <div className="pt-4 text-center">
                  <button
                    onClick={() => setGrpoShown((n) => n + PAGE)}
                    className="rounded-lg border border-ink-300/50 bg-surface px-4 py-1.5 text-xs font-semibold text-ink-700 hover:text-ink-900"
                  >
                    Show more ({formatNumber(grpoFiltered.length - grpoShown)} left)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
 
        {/* Live purchase order list */}
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <p className="flex items-center gap-2 text-base font-semibold text-ink-900">
              <ShoppingBag size={18} className="text-brand-600" />
              Purchase Order List
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex rounded-xl border border-ink-300/50 bg-surface p-1 text-xs">
                {(['All', ...STATUS_ORDER] as const).map((s) => (
                  <button
                    key={s}
                    onClick={() => setStatusFilter(s)}
                    className={`rounded-lg px-2.5 py-1 font-medium ${
                      statusFilter === s ? 'bg-brand-600 text-white' : 'text-ink-500 hover:text-ink-900'
                    }`}
                  >
                    {s}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2 rounded-xl border border-ink-300/50 bg-surface px-3 py-2">
                <Search size={16} className="text-ink-500" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search PO number or vendor"
                  className="w-56 bg-transparent text-sm outline-none placeholder:text-ink-500"
                />
              </div>
              <div className="flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700">
                <ShoppingBag size={16} />
                {formatNumber(filtered.length)} orders
              </div>
            </div>
          </div>
 
          {loading && <p className="p-6 text-center text-sm text-ink-500">Loading purchase orders…</p>}
          {!loading && !error && (
            <>
              <DataTable
                columns={columns}
                rows={filtered.slice(0, shown)}
                keyField={(r) => String(r.DocEntry)}
                emptyMessage="No purchase orders match this range or filter."
              />
              {filtered.length > shown && (
                <div className="pt-4 text-center">
                  <button
                    onClick={() => setShown((n) => n + PAGE)}
                    className="rounded-lg border border-ink-300/50 bg-surface px-4 py-1.5 text-xs font-semibold text-ink-700 hover:text-ink-900"
                  >
                    Show more ({formatNumber(filtered.length - shown)} left)
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
 