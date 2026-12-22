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
import { ClipboardList, Cog, Factory, Layers, PackageOpen, PlayCircle, RefreshCw, Search } from 'lucide-react';
import Topbar from '../../components/Topbar';
import DataTable, { type Column } from '../../components/DataTable';
import { DEFAULT_FROM, TODAY } from '../../lib/dates';
import { SampleNotice } from '../../components/SampleNotice';
import {
  backendApi,
  type OpenProductionFlag,
  type ProductionStatus,
  type SapProductionOrder,
} from '../../lib/api';
import { formatCurrency, formatDate, formatNumber } from '../../lib/format';

/* ------------------------------------------------------------------ */
/* Error handling (same rules as the Purchase tab)                     */
/* ------------------------------------------------------------------ */

function describeError(err: any, what = 'production orders'): string {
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
    return `${msg} (${status}). VITE_DEV_BEARER_TOKEN does not match DEV_BEARER_TOKEN in the backend .env, or DEV_USER_ROLE cannot read production.`;
  }
  if (/not permitted/i.test(msg)) {
    // SAP authorization gap: the message from the backend already says what the SAP admin must change.
    return msg;
  }
  if (status === 502) {
    return `${msg}. SAP rejected the request; the reason is shown above and in the backend terminal.`;
  }
  if (status && status >= 500) {
    return `${msg} (${status}). The backend could not read ${what} from SAP. Check the backend terminal for the SAP error.`;
  }
  return `${msg}${status ? ` (${status})` : ''}.`;
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const STATUS_ORDER: ProductionStatus[] = ['Planned', 'Released', 'In Process', 'Closed', 'Cancelled'];

const STATUS_COLOR: Record<ProductionStatus, string> = {
  Planned: '#94a3b8',
  Released: '#4f46e5',
  'In Process': '#f59e0b',
  Closed: '#22c55e',
  Cancelled: '#f43f5e',
};

const STATUS_STYLE: Record<ProductionStatus, string> = {
  Planned: 'bg-slate-100 text-ink-700',
  Released: 'bg-blue-50 text-blue-700',
  'In Process': 'bg-amber-50 text-accent-amber',
  Closed: 'bg-emerald-50 text-accent-green',
  Cancelled: 'bg-rose-50 text-accent-rose',
};

const OPEN_FLAGS: OpenProductionFlag[] = ['Completed - Not Closed', 'Overdue', 'In Process', 'Released', 'Planned'];

const FLAG_STYLE: Record<OpenProductionFlag, string> = {
  'Completed - Not Closed': 'bg-violet-50 text-accent-purple',
  Overdue: 'bg-rose-50 text-accent-rose',
  'In Process': 'bg-amber-50 text-accent-amber',
  Released: 'bg-blue-50 text-blue-700',
  Planned: 'bg-slate-100 text-ink-700',
};

const SHARE_COLORS = ['#4f46e5', '#14b8a6', '#f59e0b', '#8b5cf6', '#f43f5e'];
const OTHER_COLOR = '#cbd5e1';

const PAGE = 200;


const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Older backends may not send Status; work it out the same way the backend does. */
function statusOf(o: SapProductionOrder): ProductionStatus {
  if (o.Status && STATUS_ORDER.includes(o.Status)) return o.Status;
  const s = String(o.ProductionOrderStatus ?? '').toLowerCase();
  if (s.includes('cancel')) return 'Cancelled';
  if (s.includes('close')) return 'Closed';
  if (s.includes('plan')) return 'Planned';
  return num(o.CompletedQuantity) > 0 || num(o.RejectedQuantity) > 0 ? 'In Process' : 'Released';
}

function flagOf(o: SapProductionOrder): OpenProductionFlag {
  if (o.OpenFlag && OPEN_FLAGS.includes(o.OpenFlag)) return o.OpenFlag;
  const planned = num(o.PlannedQuantity);
  if (planned > 0 && num(o.CompletedQuantity) >= planned) return 'Completed - Not Closed';
  const due = String(o.DueDate ?? '').slice(0, 10);
  if (due && due < TODAY) return 'Overdue';
  const s = statusOf(o);
  return s === 'Planned' ? 'Planned' : s === 'In Process' ? 'In Process' : 'Released';
}

/** Axis labels: 1.2M, 850K, 0. */
function compact(v: number): string {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) return `${(v / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
  if (abs >= 1_000) return `${(v / 1_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}K`;
  return String(Math.round(v));
}

const qtyText = (v: number) => formatNumber(Math.round(v * 100) / 100);

interface Row extends SapProductionOrder {
  status: ProductionStatus;
  value: number;
  planned: number;
  completed: number;
  product: string;
}

interface OpenRow extends Row {
  flag: OpenProductionFlag;
  days: number;
}

function toRow(o: SapProductionOrder): Row {
  return {
    ...o,
    status: statusOf(o),
    value: num(o.Value),
    planned: num(o.PlannedQuantity),
    completed: num(o.CompletedQuantity),
    product: String(o.ProductDescription || o.ItemNo || '—'),
  };
}

/** Newest first: order date, then document number. */
function byNewest(a: Row, b: Row): number {
  const da = String(a.PostingDate ?? ''), db = String(b.PostingDate ?? '');
  if (da !== db) return da < db ? 1 : -1;
  return num(b.DocumentNumber) - num(a.DocumentNumber);
}

type Metric = 'value' | 'qty';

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
  icon: typeof Factory;
  tint: Tint;
  progress: number;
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

function Pills<T extends string>({ options, value, onChange }: { options: readonly T[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="flex flex-wrap rounded-xl border border-ink-300/50 bg-surface p-1 text-xs">
      {options.map((s) => (
        <button
          key={s}
          onClick={() => onChange(s)}
          className={`rounded-lg px-2.5 py-1 font-medium ${value === s ? 'bg-brand-600 text-white' : 'text-ink-500 hover:text-ink-900'}`}
        >
          {s}
        </button>
      ))}
    </div>
  );
}

function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="flex items-center gap-2 rounded-xl border border-ink-300/50 bg-surface px-3 py-2">
      <Search size={16} className="text-ink-500" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-56 bg-transparent text-sm outline-none placeholder:text-ink-500"
      />
    </div>
  );
}

function ShowMore({ left, onClick }: { left: number; onClick: () => void }) {
  if (left <= 0) return null;
  return (
    <div className="pt-4 text-center">
      <button
        onClick={onClick}
        className="rounded-lg border border-ink-300/50 bg-surface px-4 py-1.5 text-xs font-semibold text-ink-700 hover:text-ink-900"
      >
        Show more ({formatNumber(left)} left)
      </button>
    </div>
  );
}

const productCell = (r: Row) => (
  <div>
    <p className="text-ink-900">{r.product}</p>
    <p className="text-xs text-ink-500">{r.ItemNo}</p>
  </div>
);

const progressCell = (r: Row) => {
  const pct = r.planned > 0 ? Math.min(1, r.completed / r.planned) : 0;
  return (
    <div className="flex items-center justify-end gap-2">
      <div className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-muted ring-1 ring-ink-300/30">
        <div className="h-full rounded-full bg-accent-green" style={{ width: `${pct * 100}%` }} />
      </div>
      <span className="w-10 text-right text-xs text-ink-500">{Math.round(pct * 100)}%</span>
    </div>
  );
};

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function ProductionTab() {
  const [from, setFrom] = useState(DEFAULT_FROM);
  const [to, setTo] = useState(TODAY);
  const [range, setRange] = useState({ from: DEFAULT_FROM, to: TODAY });
  const [reloadKey, setReloadKey] = useState(0);

  // Production orders (live SAP ProductionOrders) for the selected range
  const [orders, setOrders] = useState<SapProductionOrder[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Open production orders (not closed in SAP), all dates
  const [openOrders, setOpenOrders] = useState<SapProductionOrder[]>([]);
  const [openTruncated, setOpenTruncated] = useState(false);
  const [openLoading, setOpenLoading] = useState(true);
  const [openError, setOpenError] = useState<string | null>(null);
  const [openQuery, setOpenQuery] = useState('');
  const [openFilter, setOpenFilter] = useState<OpenProductionFlag | 'All'>('All');
  const [openShown, setOpenShown] = useState(PAGE);

  const [metricChoice, setMetricChoice] = useState<Metric | null>(null);
  const [itemStatus, setItemStatus] = useState<ProductionStatus | 'All'>('All');
  const [itemShown, setItemShown] = useState(25);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<ProductionStatus | 'All'>('All');
  const [shown, setShown] = useState(PAGE);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    backendApi
      .productionOrders(range.from, range.to, 5000)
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
    setOpenLoading(true);
    setOpenError(null);
    backendApi
      .openProductionOrders(5000)
      .then((res) => {
        if (cancelled) return;
        setOpenOrders(res?.items ?? []);
        setOpenTruncated(Boolean(res?.truncated));
      })
      .catch((err) => {
        if (!cancelled) {
          setOpenOrders([]);
          setOpenError(describeError(err, 'open production orders'));
        }
      })
      .finally(() => {
        if (!cancelled) setOpenLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  /* ---------------- Derived analytics ---------------- */

  const rows: Row[] = useMemo(() => orders.map(toRow).sort(byNewest), [orders]);

  // Production orders carry no amount in SAP; value = planned qty x item cost. If SAP has no item costs, show quantities.
  const hasValue = useMemo(() => rows.some((r) => r.value > 0), [rows]);
  const metric: Metric = metricChoice ?? (hasValue || rows.length === 0 ? 'value' : 'qty');
  const measure = (r: Row) => (metric === 'value' ? r.value : r.planned);
  const money = (v: number) => {
    const abs = Math.abs(v);
    if (abs >= 1_000_000) return `PKR ${(v / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
    if (abs >= 1_000) return `PKR ${(v / 1_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}K`;
    return formatCurrency(v, 'PKR');
  };
  const fmt = (v: number) => (metric === 'value' ? money(v) : `${compact(v)} qty`);
  const metricLabel = metric === 'value' ? 'value' : 'planned quantity';

  const totals = useMemo(() => {
    const byStatus = Object.fromEntries(
      STATUS_ORDER.map((s) => [s, { count: 0, value: 0, qty: 0 }]),
    ) as Record<ProductionStatus, { count: number; value: number; qty: number }>;
    let completedQty = 0, plannedQty = 0;
    for (const r of rows) {
      const b = byStatus[r.status];
      b.count++;
      b.value += r.value;
      b.qty += r.planned;
      if (r.status !== 'Cancelled') {
        completedQty += r.completed;
        plannedQty += r.planned;
      }
    }
    const pick = (s: ProductionStatus) => (metric === 'value' ? byStatus[s].value : byStatus[s].qty);
    const openStatuses: ProductionStatus[] = ['Planned', 'Released', 'In Process'];
    const openCount = openStatuses.reduce((n, s) => n + byStatus[s].count, 0);
    const openMeasure = openStatuses.reduce((n, s) => n + pick(s), 0);
    const total = openMeasure + pick('Closed');
    return {
      byStatus,
      pick,
      activeCount: rows.length - byStatus.Cancelled.count,
      openCount,
      openMeasure,
      total,
      completedQty,
      plannedQty,
    };
  }, [rows, metric]);

  const monthly = useMemo(() => {
    const buckets = new Map<string, { month: string; open: number; closed: number; cancelled: number }>();
    for (const r of rows) {
      const d = new Date(r.PostingDate);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth()).padStart(2, '0')}`;
      const b = buckets.get(key) ?? {
        month: `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`,
        open: 0,
        closed: 0,
        cancelled: 0,
      };
      const v = measure(r);
      if (r.status === 'Cancelled') b.cancelled += v;
      else if (r.status === 'Closed') b.closed += v;
      else b.open += v;
      buckets.set(key, b);
    }
    return [...buckets.entries()].sort(([a], [b]) => (a > b ? 1 : -1)).map(([, v]) => v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, metric]);

  // Items (products) ranked by value or planned qty, any status except cancelled
  const productTotals = useMemo(() => {
    const map = new Map<string, { code: string; name: string; value: number; count: number }>();
    for (const r of rows) {
      if (r.status === 'Cancelled') continue;
      const code = String(r.ItemNo ?? '');
      const cur = map.get(code) ?? { code, name: r.product, value: 0, count: 0 };
      cur.value += measure(r);
      cur.count++;
      map.set(code, cur);
    }
    return [...map.values()].sort((a, b) => b.value - a.value);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, metric]);

  const share = useMemo(() => {
    const top = productTotals.slice(0, 5).map((v, i) => ({ name: v.name, code: v.code, value: v.value, color: SHARE_COLORS[i] }));
    const other = productTotals.slice(5).reduce((s, v) => s + v.value, 0);
    const slices = other > 0 ? [...top, { name: 'Other', code: '__other', value: other, color: OTHER_COLOR }] : top;
    return slices.filter((s) => s.value > 0);
  }, [productTotals]);
  const shareTotal = share.reduce((s, d) => s + d.value, 0) || 1;

  const topOrders = useMemo(
    () =>
      rows
        .filter((r) => r.status !== 'Cancelled')
        .sort((a, b) => measure(b) - measure(a))
        .slice(0, 10)
        .map((r) => {
          const label = `PRD-${r.DocumentNumber} · ${r.product}`;
          return {
            name: label.length > 28 ? `${label.slice(0, 27)}…` : label,
            fullName: `PRD-${r.DocumentNumber} · ${r.product} (${r.status})`,
            value: measure(r),
            planned: r.planned,
            completed: r.completed,
          };
        }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows, metric],
  );

  // Item details by status, largest first
  const itemDetails = useMemo(() => {
    const map = new Map<string, { code: string; name: string; orders: number; planned: number; completed: number; value: number; statuses: Set<ProductionStatus> }>();
    for (const r of rows) {
      if (itemStatus !== 'All' && r.status !== itemStatus) continue;
      const code = String(r.ItemNo ?? '');
      const cur = map.get(code) ?? { code, name: r.product, orders: 0, planned: 0, completed: 0, value: 0, statuses: new Set() };
      cur.orders++;
      cur.planned += r.planned;
      cur.completed += r.completed;
      cur.value += r.value;
      cur.statuses.add(r.status);
      map.set(code, cur);
    }
    return [...map.values()]
      .map((v) => ({ ...v, open: Math.max(0, v.planned - v.completed), statusList: STATUS_ORDER.filter((s) => v.statuses.has(s)) }))
      .sort((a, b) => (metric === 'value' ? b.value - a.value : b.planned - a.planned) || b.orders - a.orders);
  }, [rows, itemStatus, metric]);

  useEffect(() => setItemShown(25), [itemStatus, orders]);

  type ItemRow = (typeof itemDetails)[number];
  const itemColumns: Column<ItemRow>[] = [
    {
      header: 'Item',
      render: (i) => (
        <div>
          <p className="text-ink-900">{i.name}</p>
          <p className="text-xs text-ink-500">{i.code}</p>
        </div>
      ),
    },
    {
      header: 'Status',
      render: (i) => (
        <div className="flex flex-wrap gap-1">
          {i.statusList.map((s) => (
            <span key={s} className={`rounded-full px-2 py-0.5 text-xs font-medium ${STATUS_STYLE[s]}`}>
              {s}
            </span>
          ))}
        </div>
      ),
    },
    { header: 'Orders', render: (i) => formatNumber(i.orders), className: 'text-right' },
    { header: 'Planned Qty', render: (i) => qtyText(i.planned), className: 'text-right' },
    { header: 'Completed Qty', render: (i) => qtyText(i.completed), className: 'text-right' },
    { header: 'Open Qty', render: (i) => qtyText(i.open), className: 'text-right' },
    { header: 'Value', render: (i) => <span className="font-semibold text-ink-900">{money(i.value)}</span>, className: 'text-right' },
  ];

  /* ---------------- Open production orders ---------------- */

  const openRows: OpenRow[] = useMemo(
    () =>
      openOrders
        .map((o) => {
          const r = toRow(o);
          const due = String(o.DueDate ?? '').slice(0, 10);
          const days =
            typeof o.DaysOverdue === 'number'
              ? o.DaysOverdue
              : due
                ? Math.max(0, Math.round((Date.parse(`${TODAY}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000))
                : 0;
          return { ...r, flag: flagOf(o), days };
        })
        .sort((a, b) => num(b.DocumentNumber) - num(a.DocumentNumber)),
    [openOrders],
  );

  const openTotals = useMemo(() => {
    const byFlag = Object.fromEntries(OPEN_FLAGS.map((f) => [f, 0])) as Record<OpenProductionFlag, number>;
    let value = 0, openQty = 0;
    for (const r of openRows) {
      byFlag[r.flag]++;
      value += r.value;
      openQty += Math.max(0, r.planned - r.completed);
    }
    return { count: openRows.length, value, openQty, byFlag };
  }, [openRows]);

  const openFiltered = useMemo(() => {
    const q = openQuery.trim().toLowerCase();
    return openRows.filter(
      (r) =>
        (openFilter === 'All' || r.flag === openFilter) &&
        (!q || `PRD-${r.DocumentNumber} ${r.DocumentNumber} ${r.ItemNo ?? ''} ${r.product}`.toLowerCase().includes(q)),
    );
  }, [openRows, openQuery, openFilter]);

  useEffect(() => setOpenShown(PAGE), [openQuery, openFilter, openOrders]);

  const openColumns: Column<OpenRow>[] = [
    { header: 'Production Order', render: (r) => <span className="font-medium text-ink-900">PRD-{r.DocumentNumber}</span> },
    { header: 'Order Date', render: (r) => formatDate(r.PostingDate) },
    { header: 'Product', render: productCell },
    { header: 'Due Date', render: (r) => (r.DueDate ? formatDate(r.DueDate) : '—') },
    {
      header: 'Days Overdue',
      render: (r) => (r.days > 0 ? <span className="font-semibold text-accent-rose">{formatNumber(r.days)}</span> : '—'),
      className: 'text-right',
    },
    { header: 'Planned', render: (r) => qtyText(r.planned), className: 'text-right' },
    { header: 'Completed', render: (r) => qtyText(r.completed), className: 'text-right' },
    { header: 'Progress', render: progressCell, className: 'text-right' },
    {
      header: 'Status',
      render: (r) => <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${FLAG_STYLE[r.flag]}`}>{r.flag}</span>,
    },
    { header: 'Value', render: (r) => <span className="font-semibold text-ink-900">{money(r.value)}</span>, className: 'text-right' },
  ];

  /* ---------------- Production order list ---------------- */

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (statusFilter === 'All' || r.status === statusFilter) &&
        (!q || `PRD-${r.DocumentNumber} ${r.DocumentNumber} ${r.ItemNo ?? ''} ${r.product}`.toLowerCase().includes(q)),
    );
  }, [rows, query, statusFilter]);

  useEffect(() => setShown(PAGE), [query, statusFilter, orders]);

  const columns: Column<Row>[] = [
    { header: 'Production Order', render: (r) => <span className="font-medium text-ink-900">PRD-{r.DocumentNumber}</span> },
    { header: 'Order Date', render: (r) => formatDate(r.PostingDate) },
    { header: 'Product', render: productCell },
    {
      header: 'Status',
      render: (r) => <span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${STATUS_STYLE[r.status]}`}>{r.status}</span>,
    },
    { header: 'Due Date', render: (r) => (r.DueDate ? formatDate(r.DueDate) : '—') },
    { header: 'Planned Qty', render: (r) => qtyText(r.planned), className: 'text-right' },
    { header: 'Completed Qty', render: (r) => qtyText(r.completed), className: 'text-right' },
    { header: 'Progress', render: progressCell, className: 'text-right' },
    { header: 'Value', render: (r) => <span className="font-semibold text-ink-900">{money(r.value)}</span>, className: 'text-right' },
  ];

  const kpi = (v: string) => (loading ? '…' : v);
  const b = totals.byStatus;

  /* ---------------- Render ---------------- */

  return (
    <div>
      <Topbar title="Production Orders" subtitle="SAP Production Order documents" />

      <div className="space-y-6 p-6">
        {/* Range controls */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="text-xs font-medium text-ink-500">Show</span>
          <Pills options={['Value', 'Quantity'] as const} value={metric === 'value' ? 'Value' : 'Quantity'} onChange={(v) => setMetricChoice(v === 'Value' ? 'value' : 'qty')} />
          <span className="ml-2 text-xs font-medium text-ink-500">Order date</span>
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
            <RefreshCw size={14} className={loading || openLoading ? 'animate-spin' : ''} />
          </button>
        </div>

        {error && <p className="rounded-xl border border-accent-rose/30 bg-rose-50 p-4 text-sm text-accent-rose">{error}</p>}

        {/* KPI row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Production Orders"
            value={kpi(formatNumber(totals.activeCount))}
            icon={ClipboardList}
            tint="brand"
            progress={rows.length ? totals.activeCount / rows.length : 0}
            footnote={`${formatNumber(b.Cancelled.count)} cancelled in range · ${fmt(totals.total)}`}
          />
          <KpiCard
            label="Total Open PO"
            value={kpi(formatNumber(totals.openCount))}
            icon={PackageOpen}
            tint="purple"
            progress={totals.activeCount ? totals.openCount / totals.activeCount : 0}
            footnote={`${fmt(totals.openMeasure)} not yet closed (planned, released, in process)`}
          />
          <KpiCard
            label="Released"
            value={kpi(formatNumber(b.Released.count))}
            icon={PlayCircle}
            tint="green"
            progress={totals.openCount ? b.Released.count / totals.openCount : 0}
            footnote={`${fmt(totals.pick('Released'))} · nothing reported yet`}
          />
          <KpiCard
            label="In Process"
            value={kpi(formatNumber(b['In Process'].count))}
            icon={Cog}
            tint="amber"
            progress={totals.openCount ? b['In Process'].count / totals.openCount : 0}
            footnote={`${fmt(totals.pick('In Process'))} · ${
              totals.plannedQty ? Math.round((totals.completedQty / totals.plannedQty) * 100) : 0
            }% of planned qty completed in range`}
          />
        </div>

        {/* Analytics row */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="card p-5 xl:col-span-2">
            <div className="mb-4 flex items-center justify-between border-b border-ink-300/30 pb-3">
              <div>
                <p className="text-base font-semibold text-ink-900">Production Order Analytics</p>
                <p className="text-xs text-ink-500">Open, closed and cancelled production order {metricLabel}, by month</p>
              </div>
              <span className="rounded-lg border border-ink-300/50 px-2 py-1 text-xs text-ink-500">Monthly</span>
            </div>

            <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
              <Figure label="Total Ordered" value={fmt(totals.total)} color="#3b82f6" />
              <Figure label="Open" value={fmt(totals.openMeasure)} color={STATUS_COLOR.Released} />
              <Figure label="Closed" value={fmt(totals.pick('Closed'))} color={STATUS_COLOR.Closed} />
              <Figure label="Cancelled" value={fmt(totals.pick('Cancelled'))} color={STATUS_COLOR.Cancelled} />
            </div>

            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v) => compact(Number(v))} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v: number) => fmt(v)} />
                  <Legend />
                  <Bar dataKey="open" name="Open" fill={STATUS_COLOR.Released} radius={[6, 6, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                  <Bar dataKey="closed" name="Closed" fill={STATUS_COLOR.Closed} radius={[6, 6, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                  <Bar dataKey="cancelled" name="Cancelled" fill={STATUS_COLOR.Cancelled} radius={[6, 6, 0, 0]} maxBarSize={18} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {!loading && monthly.length === 0 && (
              <p className="pt-2 text-center text-sm text-ink-500">No production orders returned for this date range.</p>
            )}
          </div>

          <div className="card p-5">
            <div className="mb-2 border-b border-ink-300/30 pb-3">
              <p className="text-base font-semibold text-ink-900">Product Share of PO {metric === 'value' ? 'Value' : 'Quantity'}</p>
              <p className="text-xs text-ink-500">Top items produced, by production order {metricLabel} in range</p>
            </div>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={share} dataKey="value" nameKey="name" innerRadius={62} outerRadius={95} paddingAngle={1} isAnimationActive={false}>
                    {share.map((d) => (
                      <Cell key={d.code} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => fmt(v)} />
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
                    {fmt(d.value)} · {((d.value / shareTotal) * 100).toFixed(1)}%
                  </span>
                </li>
              ))}
            </ul>
            {!loading && share.length === 0 && <p className="pt-2 text-center text-xs text-ink-500">No production order data in range.</p>}
          </div>
        </div>

        {/* Second analytics row */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="card p-5 xl:col-span-2">
            <div className="mb-4 border-b border-ink-300/30 pb-3">
              <p className="text-base font-semibold text-ink-900">Top 10 Production Orders</p>
              <p className="text-xs text-ink-500">Largest production orders by {metricLabel}, cancelled orders excluded</p>
            </div>
            <div style={{ height: Math.max(180, topOrders.length * 34) }}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={topOrders} layout="vertical" margin={{ left: 8, right: 24 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" tickFormatter={(v) => compact(Number(v))} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis type="category" dataKey="name" width={230} tick={{ fontSize: 12, fill: '#334155' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(v: number, _n, item: any) => [
                      `${fmt(v)} (completed ${qtyText(item?.payload?.completed ?? 0)} of ${qtyText(item?.payload?.planned ?? 0)})`,
                      metric === 'value' ? 'Value' : 'Planned qty',
                    ]}
                    labelFormatter={(_l, p: any) => p?.[0]?.payload?.fullName ?? ''}
                  />
                  <Bar dataKey="value" name={metric === 'value' ? 'Value' : 'Planned qty'} fill="#4f46e5" radius={[0, 6, 6, 0]} maxBarSize={18} isAnimationActive={false} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card p-5">
            <div className="mb-4 border-b border-ink-300/30 pb-3">
              <p className="text-base font-semibold text-ink-900">Production Order (PO) Status</p>
              <p className="text-xs text-ink-500">Orders and {metricLabel} by status</p>
            </div>
            <ul className="space-y-4">
              {STATUS_ORDER.map((s) => {
                const bs = b[s];
                const pct = rows.length ? bs.count / rows.length : 0;
                return (
                  <li key={s}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="flex items-center gap-2 font-medium text-ink-900">
                        <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: STATUS_COLOR[s] }} />
                        {s}
                      </span>
                      <span className="text-ink-500">
                        {formatNumber(bs.count)} POs · <span className="font-semibold text-ink-900">{fmt(totals.pick(s))}</span>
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

        {(truncated || openTruncated || (!loading && rows.length > 0 && !hasValue)) && (
          <SampleNotice>
            {!loading && rows.length > 0 && !hasValue && (
              <>
                SAP production orders have no amount of their own; value is planned quantity × the item's cost (AvgStdPrice) in SAP Items.
                No item costs came back, so the charts show planned quantity.{' '}
              </>
            )}
            {(truncated || openTruncated) && <>SAP returned more rows than the backend page limit (SAP_MAX_PAGES); totals cover the first pages only.</>}
          </SampleNotice>
        )}

        {/* Item details by status */}
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-base font-semibold text-ink-900">
                <Layers size={18} className="text-brand-600" />
                Item Details by Status
              </p>
              <p className="text-xs text-ink-500">Items on production orders in range, largest {metricLabel} first</p>
            </div>
            <Pills options={['All', ...STATUS_ORDER] as const} value={itemStatus} onChange={setItemStatus} />
          </div>
          {loading && <p className="p-6 text-center text-sm text-ink-500">Loading production orders…</p>}
          {!loading && !error && (
            <>
              <DataTable
                columns={itemColumns}
                rows={itemDetails.slice(0, itemShown)}
                keyField={(i) => i.code}
                emptyMessage="No items for this status in range."
              />
              <ShowMore left={itemDetails.length - itemShown} onClick={() => setItemShown((n) => n + 50)} />
            </>
          )}
        </div>

        {/* Open production orders: not closed in SAP */}
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-base font-semibold text-ink-900">
                <Factory size={18} className="text-brand-600" />
                Open Production Orders — Completed or Not Closed
              </p>
              <p className="text-xs text-ink-500">
                Planned and released production orders SAP has not closed yet, all dates, newest first
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Pills options={['All', ...OPEN_FLAGS] as const} value={openFilter} onChange={setOpenFilter} />
              <SearchBox value={openQuery} onChange={setOpenQuery} placeholder="Search order number or item" />
            </div>
          </div>

          <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
            <Figure label="Open Orders" value={formatNumber(openTotals.count)} color="#4f46e5" />
            <Figure label="Open Value" value={money(openTotals.value)} color={STATUS_COLOR['In Process']} />
            <Figure label="Completed, Not Closed" value={formatNumber(openTotals.byFlag['Completed - Not Closed'])} color="#8b5cf6" />
            <Figure label="Overdue" value={formatNumber(openTotals.byFlag.Overdue)} color={STATUS_COLOR.Cancelled} />
          </div>

          {openLoading && <p className="p-6 text-center text-sm text-ink-500">Loading open production orders…</p>}
          {openError && !openLoading && <p className="p-6 text-center text-sm text-accent-rose">{openError}</p>}
          {!openLoading && !openError && (
            <>
              <DataTable
                columns={openColumns}
                rows={openFiltered.slice(0, openShown)}
                keyField={(r) => String(r.AbsoluteEntry ?? r.DocumentNumber)}
                emptyMessage="No open production orders: everything is closed in SAP."
              />
              <ShowMore left={openFiltered.length - openShown} onClick={() => setOpenShown((n) => n + PAGE)} />
            </>
          )}
        </div>

        {/* Production order list */}
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <p className="flex items-center gap-2 text-base font-semibold text-ink-900">
              <ClipboardList size={18} className="text-brand-600" />
              Production Order List
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Pills options={['All', ...STATUS_ORDER] as const} value={statusFilter} onChange={setStatusFilter} />
              <SearchBox value={query} onChange={setQuery} placeholder="Search order number or item" />
              <div className="flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700">
                <Factory size={16} />
                {formatNumber(filtered.length)} orders
              </div>
            </div>
          </div>

          {loading && <p className="p-6 text-center text-sm text-ink-500">Loading production orders…</p>}
          {!loading && !error && (
            <>
              <DataTable
                columns={columns}
                rows={filtered.slice(0, shown)}
                keyField={(r) => String(r.AbsoluteEntry ?? r.DocumentNumber)}
                emptyMessage="No production orders match this range or filter."
              />
              <ShowMore left={filtered.length - shown} onClick={() => setShown((n) => n + PAGE)} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
