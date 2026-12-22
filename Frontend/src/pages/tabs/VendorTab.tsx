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
import { Banknote, FileText, RefreshCw, Search, Truck, Wallet } from 'lucide-react';
import Topbar from '../../components/Topbar';
import DataTable, { type Column } from '../../components/DataTable';
import { DEFAULT_FROM, TODAY } from '../../lib/dates';
import { SampleNotice } from '../../components/SampleNotice';
import { backendApi, type SapPurchaseInvoice, type SapVendor } from '../../lib/api';
import { isInvoiceCancelled } from '../../lib/analytics';
import { formatCompactNumber, formatCurrency, formatDate, formatNumber } from '../../lib/format';
 
/* ------------------------------------------------------------------ */
/* Error handling (same rules as the Customers tab)                    */
/* ------------------------------------------------------------------ */
 
function describeError(err: any, what = 'vendors'): string {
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
    return `${msg} (${status}). VITE_DEV_BEARER_TOKEN does not match DEV_BEARER_TOKEN in the backend .env, or DEV_USER_ROLE cannot read vendors.`;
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
 
const COLORS = {
  paid: '#22c55e',
  pending: '#f59e0b',
  invoiced: '#4f46e5',
  cancelled: '#f43f5e',
};
 
 
/** PaidToDate is only present if it is listed in SAP_PURCHASE_INVOICES_SELECT in the backend .env. */
function paidOf(inv: SapPurchaseInvoice): number | null {
  const raw = inv.PaidToDate;
  if (raw === undefined || raw === null || (raw as unknown) === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}
 
function numOrNull(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}
 
/** Most common DocCurrency in the loaded invoices (SAP local currency, e.g. PKR). */
function dominantCurrency(invoices: SapPurchaseInvoice[]): { code: string; mixed: boolean } {
  const counts = new Map<string, number>();
  for (const inv of invoices) {
    const c = String(inv.DocCurrency ?? '').trim();
    if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  if (counts.size === 0) return { code: 'PKR', mixed: false };
  const [code] = [...counts.entries()].sort((a, b) => b[1] - a[1])[0];
  return { code, mixed: counts.size > 1 };
}
 
interface VendorRow extends SapVendor {
  invoiceCount: number;
  invoiced: number;
  /** Amount owed to the vendor: SAP account balance, or unpaid purchase invoices if SAP has no balance field. */
  balance: number | null;
  lastInvoice: string | null;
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
  icon: typeof Truck;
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
 
export default function VendorTab() {
  // Date range for purchase invoices
  const [from, setFrom] = useState(DEFAULT_FROM);
  const [to, setTo] = useState(TODAY);
  const [range, setRange] = useState({ from: DEFAULT_FROM, to: TODAY });
  const [reloadKey, setReloadKey] = useState(0);
 
  // Vendors (live SAP BusinessPartners, CardType = cSupplier) — loaded independently
  // so the table still shows even if purchase invoices fail, and vice versa.
  const [vendors, setVendors] = useState<SapVendor[]>([]);
  const [balanceField, setBalanceField] = useState<string | null>(null);
  const [vendorsTruncated, setVendorsTruncated] = useState(false);
  const [vendorsLoading, setVendorsLoading] = useState(true);
  const [vendorsError, setVendorsError] = useState<string | null>(null);
 
  // Purchase invoices (live SAP PurchaseInvoices = A/P invoices) for the selected range
  const [invoices, setInvoices] = useState<SapPurchaseInvoice[]>([]);
  const [invoicesTruncated, setInvoicesTruncated] = useState(false);
  const [invoicesLoading, setInvoicesLoading] = useState(true);
  const [invoicesError, setInvoicesError] = useState<string | null>(null);
 
  const [query, setQuery] = useState('');
 
  useEffect(() => {
    let cancelled = false;
    setVendorsLoading(true);
    setVendorsError(null);
    backendApi
      .vendors(5000)
      .then((res) => {
        if (cancelled) return;
        setVendors(res?.items ?? []);
        setBalanceField(res?.balanceField ?? null);
        setVendorsTruncated(Boolean(res?.truncated));
      })
      .catch((err) => {
        if (!cancelled) {
          setVendors([]);
          setVendorsError(describeError(err, 'vendors'));
        }
      })
      .finally(() => {
        if (!cancelled) setVendorsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);
 
  useEffect(() => {
    let cancelled = false;
    setInvoicesLoading(true);
    setInvoicesError(null);
    backendApi
      .purchaseInvoices(range.from, range.to, 5000)
      .then((res) => {
        if (cancelled) return;
        setInvoices(res?.items ?? []);
        setInvoicesTruncated(Boolean(res?.truncated));
      })
      .catch((err) => {
        if (!cancelled) {
          setInvoices([]);
          setInvoicesError(describeError(err, 'purchase invoices'));
        }
      })
      .finally(() => {
        if (!cancelled) setInvoicesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [range, reloadKey]);
 
  /* ---------------- Derived analytics ---------------- */
 
  const currency = useMemo(() => dominantCurrency(invoices), [invoices]);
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
 
  const hasPaidData = useMemo(() => invoices.some((inv) => paidOf(inv) !== null), [invoices]);
  const hasSapBalance = Boolean(balanceField);
 
  const totals = useMemo(() => {
    let invoiced = 0;
    let paid = 0;
    let cancelledAmt = 0;
    let activeCount = 0;
    for (const inv of invoices) {
      const amount = Number(inv.DocTotal) || 0;
      if (isInvoiceCancelled(inv.Canceled)) {
        cancelledAmt += amount;
        continue;
      }
      activeCount++;
      invoiced += amount;
      paid += paidOf(inv) ?? 0;
    }
    const pending = Math.max(0, invoiced - paid);
    return {
      invoiced,
      paid,
      pending,
      cancelled: cancelledAmt,
      activeCount,
      avg: activeCount ? invoiced / activeCount : 0,
    };
  }, [invoices]);
 
  const monthly = useMemo(() => {
    const buckets = new Map<string, { month: string; paid: number; pending: number; invoiced: number; cancelled: number }>();
    for (const inv of invoices) {
      const d = new Date(inv.DocDate);
      if (Number.isNaN(d.getTime())) continue;
      const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth()).padStart(2, '0')}`;
      const b = buckets.get(key) ?? {
        month: `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`,
        paid: 0,
        pending: 0,
        invoiced: 0,
        cancelled: 0,
      };
      const amount = Number(inv.DocTotal) || 0;
      if (isInvoiceCancelled(inv.Canceled)) {
        b.cancelled += amount;
      } else {
        b.invoiced += amount;
        const p = paidOf(inv) ?? 0;
        b.paid += p;
        b.pending += Math.max(0, amount - p);
      }
      buckets.set(key, b);
    }
    return [...buckets.entries()].sort(([a], [b]) => (a > b ? 1 : -1)).map(([, v]) => v);
  }, [invoices]);
 
  const donut = useMemo(() => {
    const slices = hasPaidData
      ? [
          { name: 'Paid', value: totals.paid, color: COLORS.paid },
          { name: 'Pending', value: totals.pending, color: COLORS.pending },
          { name: 'Cancelled', value: totals.cancelled, color: COLORS.cancelled },
        ]
      : [
          { name: 'Invoiced', value: totals.invoiced, color: COLORS.invoiced },
          { name: 'Cancelled', value: totals.cancelled, color: COLORS.cancelled },
        ];
    return slices.filter((s) => s.value > 0);
  }, [hasPaidData, totals]);
  const donutTotal = donut.reduce((s, d) => s + d.value, 0) || 1;
 
  // Per-vendor enrichment of the live vendor list
  const rows: VendorRow[] = useMemo(() => {
    const byCode = new Map<string, { count: number; invoiced: number; due: number; last: string | null }>();
    for (const inv of invoices) {
      if (isInvoiceCancelled(inv.Canceled)) continue;
      const code = String(inv.CardCode ?? '');
      const amount = Number(inv.DocTotal) || 0;
      const p = paidOf(inv) ?? 0;
      const cur = byCode.get(code) ?? { count: 0, invoiced: 0, due: 0, last: null };
      cur.count++;
      cur.invoiced += amount;
      cur.due += Math.max(0, amount - p);
      if (!cur.last || String(inv.DocDate) > cur.last) cur.last = String(inv.DocDate);
      byCode.set(code, cur);
    }
    return vendors.map((v) => {
      const s = byCode.get(String(v.CardCode));
      // Prefer SAP's own account balance (all open items, any date). If SAP did not return one,
      // fall back to unpaid purchase invoices in the selected range.
      const sapBalance = hasSapBalance ? numOrNull(v.OpenBalance) : null;
      const balance = sapBalance ?? (hasPaidData ? s?.due ?? 0 : null);
      return {
        ...v,
        invoiceCount: s?.count ?? 0,
        invoiced: s?.invoiced ?? 0,
        balance,
        lastInvoice: s?.last ?? null,
      };
    });
  }, [vendors, invoices, hasPaidData, hasSapBalance]);
 
  const totalOpenBalance = useMemo(
    () => rows.reduce((sum, r) => sum + Math.max(0, r.balance ?? 0), 0),
    [rows],
  );
  const vendorsWithBalance = rows.filter((r) => (r.balance ?? 0) > 0).length;
  const activeVendors = rows.filter((r) => r.invoiceCount > 0).length;
  const balanceKnown = hasSapBalance || hasPaidData;
 
  const filtered = useMemo(() => {
    // Hide vendors with no data at all (no open balance and no purchase invoices in range),
    // then sort by Open Balance, highest first.
    const withData = rows
      .filter((r) => (r.balance !== null && r.balance !== 0) || r.invoiceCount > 0)
      .sort((a, b) => {
        const ab = a.balance ?? Number.NEGATIVE_INFINITY;
        const bb = b.balance ?? Number.NEGATIVE_INFINITY;
        if (bb !== ab) return bb - ab;
        return b.invoiced - a.invoiced;
      });
    const q = query.trim().toLowerCase();
    if (!q) return withData;
    return withData.filter((r) => `${r.CardCode ?? ''} ${r.CardName ?? ''}`.toLowerCase().includes(q));
  }, [rows, query]);
 
  const columns: Column<VendorRow>[] = [
    { header: 'Vendor Code', render: (r) => <span className="font-medium text-ink-900">{r.CardCode}</span> },
    { header: 'Vendor Name', render: (r) => r.CardName },
    { header: 'Purchase Invoices', render: (r) => formatNumber(r.invoiceCount), className: 'text-right' },
    { header: 'Amount Invoiced', render: (r) => (r.invoiced ? money(r.invoiced) : '—'), className: 'text-right' },
    { header: 'Last Invoice', render: (r) => (r.lastInvoice ? formatDate(r.lastInvoice) : '—') },
    {
      header: 'Open Balance',
      render: (r) =>
        r.balance === null ? (
          '—'
        ) : r.balance > 0 ? (
          <span className="font-semibold text-accent-amber">{money(r.balance)}</span>
        ) : (
          money(r.balance)
        ),
      className: 'text-right',
    },
  ];
 
  const kpiLoading = (v: string, loading: boolean) => (loading ? '…' : v);
  const balanceLoading = vendorsLoading || (!hasSapBalance && invoicesLoading);
 
  /* ---------------- Render ---------------- */
 
  return (
    <div>
      <Topbar title="Vendors" subtitle="SAP Business Partners (vendor type) and their A/P invoices" />
 
      <div className="space-y-6 p-6">
        {/* Range controls */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span className="text-xs font-medium text-ink-500">Purchase invoice date</span>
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
            <RefreshCw size={14} className={vendorsLoading || invoicesLoading ? 'animate-spin' : ''} />
          </button>
        </div>
 
        {invoicesError && (
          <p className="rounded-xl border border-accent-rose/30 bg-rose-50 p-4 text-sm text-accent-rose">{invoicesError}</p>
        )}
 
        {/* KPI row */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiCard
            label="Open Balance Due"
            value={kpiLoading(balanceKnown ? money(totalOpenBalance) : '—', balanceLoading)}
            icon={Wallet}
            tint="amber"
            progress={vendors.length ? vendorsWithBalance / vendors.length : 0}
            footnote={
              balanceKnown
                ? `Owed to ${formatNumber(vendorsWithBalance)} vendors${hasSapBalance ? ' (SAP account balance)' : ' (unpaid invoices in range)'}`
                : 'Add CurrentAccountBalance or PaidToDate in the backend .env to show'
            }
          />
          <KpiCard
            label="Vendors"
            value={kpiLoading(formatNumber(vendors.length), vendorsLoading)}
            icon={Truck}
            tint="brand"
            progress={vendors.length ? activeVendors / vendors.length : 0}
            footnote={`${formatNumber(activeVendors)} invoiced in range`}
          />
          <KpiCard
            label="Purchase Invoices"
            value={kpiLoading(formatNumber(totals.activeCount), invoicesLoading)}
            icon={FileText}
            tint="green"
            progress={invoices.length ? totals.activeCount / invoices.length : 0}
            footnote={`${formatNumber(invoices.length - totals.activeCount)} cancelled in range`}
          />
          <KpiCard
            label="Amount Invoiced"
            value={kpiLoading(money(totals.invoiced), invoicesLoading)}
            icon={Banknote}
            tint="purple"
            progress={hasPaidData && totals.invoiced ? totals.paid / totals.invoiced : 1}
            footnote={`Avg. invoice ${money(totals.avg)}`}
          />
        </div>
 
        {/* Analytics row */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="card p-5 xl:col-span-2">
            <div className="mb-4 flex items-center justify-between border-b border-ink-300/30 pb-3">
              <p className="text-base font-semibold text-ink-900">Purchase Analytics</p>
              <span className="rounded-lg border border-ink-300/50 px-2 py-1 text-xs text-ink-500">Monthly</span>
            </div>
 
            <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
              <Figure label="Total Purchases" value={money(totals.invoiced)} color="#3b82f6" />
              <Figure label="Paid" value={hasPaidData ? money(totals.paid) : '—'} color="#22c55e" />
              <Figure label="Pending" value={hasPaidData ? money(totals.pending) : '—'} color="#f59e0b" />
              <Figure label="Cancelled" value={money(totals.cancelled)} color="#f43f5e" />
            </div>
 
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthly} barGap={4}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis
                    tickFormatter={(v) => formatCompactNumber(Number(v))}
                    tick={{ fontSize: 12, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip formatter={(v: number) => money(v)} />
                  <Legend />
                  {hasPaidData ? (
                    <>
                      <Bar dataKey="paid" name="Paid" fill={COLORS.paid} radius={[6, 6, 0, 0]} maxBarSize={18} />
                      <Bar dataKey="pending" name="Pending" fill={COLORS.pending} radius={[6, 6, 0, 0]} maxBarSize={18} />
                    </>
                  ) : (
                    <>
                      <Bar dataKey="invoiced" name="Invoiced" fill={COLORS.invoiced} radius={[6, 6, 0, 0]} maxBarSize={18} />
                      <Bar dataKey="cancelled" name="Cancelled" fill={COLORS.cancelled} radius={[6, 6, 0, 0]} maxBarSize={18} />
                    </>
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
            {!invoicesLoading && monthly.length === 0 && (
              <p className="pt-2 text-center text-sm text-ink-500">No purchase invoices returned for this date range.</p>
            )}
          </div>
 
          <div className="card p-5">
            <div className="mb-2 flex items-center justify-between border-b border-ink-300/30 pb-3">
              <p className="text-base font-semibold text-ink-900">Payables Analytics</p>
              <span className="rounded-lg border border-ink-300/50 px-2 py-1 text-xs text-ink-500">In range</span>
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={donut}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={54}
                    outerRadius={84}
                    paddingAngle={1}
                    label={({ percent }) => `${((percent ?? 0) * 100).toFixed(1)}%`}
                    labelLine={false}
                  >
                    {donut.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => money(v)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2 text-center">
              {(hasPaidData
                ? [
                    { name: 'Invoiced', value: totals.invoiced, color: COLORS.invoiced },
                    { name: 'Paid', value: totals.paid, color: COLORS.paid },
                    { name: 'Pending', value: totals.pending, color: COLORS.pending },
                  ]
                : [
                    { name: 'Invoiced', value: totals.invoiced, color: COLORS.invoiced },
                    { name: 'Cancelled', value: totals.cancelled, color: COLORS.cancelled },
                    { name: 'Avg. invoice', value: totals.avg, color: '#64748b' },
                  ]
              ).map((d) => (
                <div key={d.name}>
                  <p className="flex items-center justify-center gap-1.5 text-xs text-ink-500">
                    <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: d.color }} />
                    {d.name}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-ink-900">{money(d.value)}</p>
                </div>
              ))}
            </div>
            {!invoicesLoading && donut.length === 0 && (
              <p className="pt-2 text-center text-xs text-ink-500">No purchase invoice data in range.</p>
            )}
            {donut.length > 0 && (
              <p className="pt-3 text-center text-[11px] text-ink-500">
                Share of {money(donutTotal)} across {formatNumber(invoices.length)} purchase invoices
              </p>
            )}
          </div>
        </div>
 
        {(!hasPaidData && !invoicesLoading && invoices.length > 0) ||
        (!hasSapBalance && !vendorsLoading && !vendorsError && vendors.length > 0) ||
        currency.mixed ||
        invoicesTruncated ||
        vendorsTruncated ? (
          <SampleNotice>
            {!hasPaidData && !invoicesLoading && invoices.length > 0 && (
              <>
                Paid and Pending need SAP's <code>PaidToDate</code> field. Add it to{' '}
                <code>SAP_PURCHASE_INVOICES_SELECT</code> in the backend <code>.env</code> and restart the backend.{' '}
              </>
            )}
            {!hasSapBalance && !vendorsLoading && !vendorsError && vendors.length > 0 && (
              <>
                SAP did not return a vendor account balance, so Open Balance is worked out from unpaid purchase invoices in
                the selected range. Check <code>SAP_VENDORS_SELECT</code> and <code>SAP_VENDOR_BALANCE_FIELD</code> in the
                backend <code>.env</code> (standard name: <code>CurrentAccountBalance</code>).{' '}
              </>
            )}
            {currency.mixed && <>Purchase invoices use more than one currency; totals are shown in {currency.code} without conversion. </>}
            {(invoicesTruncated || vendorsTruncated) && (
              <>SAP returned more rows than the backend page limit (SAP_MAX_PAGES); totals cover the first pages only.</>
            )}
          </SampleNotice>
        ) : null}
 
        {/* Live vendor list */}
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <p className="flex items-center gap-2 text-base font-semibold text-ink-900">
              <Truck size={18} className="text-brand-600" />
              Vendor List
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2 rounded-xl border border-ink-300/50 bg-surface px-3 py-2">
                <Search size={16} className="text-ink-500" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search by code or name"
                  className="w-64 bg-transparent text-sm outline-none placeholder:text-ink-500"
                />
              </div>
              <div className="flex items-center gap-2 rounded-xl bg-brand-50 px-3 py-2 text-sm font-medium text-brand-700">
                <Truck size={16} />
                {filtered.length} vendors with data
              </div>
            </div>
          </div>
 
          {vendorsLoading && <p className="p-6 text-center text-sm text-ink-500">Loading vendors…</p>}
          {vendorsError && !vendorsLoading && <p className="p-6 text-center text-sm text-accent-rose">{vendorsError}</p>}
          {!vendorsLoading && !vendorsError && (
            <DataTable
              columns={columns}
              rows={filtered}
              keyField={(r) => String(r.CardCode)}
              emptyMessage="No vendors with an open balance or purchase invoices in this range."
            />
          )}
        </div>
      </div>
    </div>
  );
}
 