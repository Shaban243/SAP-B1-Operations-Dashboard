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
import { DollarSign, FileText, Receipt, Users } from 'lucide-react';
import StatCard from '../../components/StatCard';
import { backendApi, type CustomerSummary, type SapInvoice } from '../../lib/api';
import { buildMonthlyInvoiceSeries, topCustomersDonut } from '../../lib/analytics';
import { formatCompactNumber, formatCurrency, formatNumber } from '../../lib/format';
import { DEFAULT_FROM, TODAY } from '../../lib/dates';
import { useAuth } from '../../lib/auth';
 
 
// Amounts in millions, e.g. "PKR 1,539.4M"; under 1M shown in thousands, e.g. "PKR 850K".
const CURRENCY = 'PKR';
const money = (v: number) => {
  const abs = Math.abs(v);
  if (abs >= 1_000_000) {
    return `${CURRENCY} ${(v / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
  }
  if (abs >= 1_000) {
    return `${CURRENCY} ${(v / 1_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}K`;
  }
  return formatCurrency(v, CURRENCY);
};
 
export default function SalesDashboard() {
  const { session } = useAuth();
  const [from, setFrom] = useState(DEFAULT_FROM);
  const [to, setTo] = useState(TODAY);
  const [appliedRange, setAppliedRange] = useState({ from: DEFAULT_FROM, to: TODAY });
 
  const [customerCount, setCustomerCount] = useState<number | null>(null);
  const [invoices, setInvoices] = useState<SapInvoice[]>([]);
  const [summary, setSummary] = useState<CustomerSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
 
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    Promise.all([
      backendApi.customers(5000),
      backendApi.invoices(appliedRange.from, appliedRange.to, 5000),
      backendApi.customerSummary(appliedRange.from, appliedRange.to),
    ])
      .then(([customersRes, invoicesRes, summaryRes]) => {
        if (cancelled) return;
        setCustomerCount(customersRes.items.length);
        setInvoices(invoicesRes.items);
        setSummary(summaryRes);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.response?.data?.message ?? err.message ?? 'Failed to load sales data.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [appliedRange]);
 
  const monthlySeries = useMemo(() => buildMonthlyInvoiceSeries(invoices), [invoices]);
  const donutData = useMemo(() => (summary ? topCustomersDonut(summary.customers) : []), [summary]);
  const totalInvoiced = summary?.customers.reduce((s, c) => s + c.documentTotal, 0) ?? 0;
  const nonCancelledCount = summary?.customers.reduce((s, c) => s + c.invoiceCount, 0) ?? 0;
  const avgInvoice = nonCancelledCount > 0 ? totalInvoiced / nonCancelledCount : 0;
  const donutTotal = donutData.reduce((s, d) => s + d.value, 0) || 1;
 
  return (
    <div>
      {/* Dark title strip, echoing the reference dashboard's top navigation bar */}
      <div className="flex items-center justify-between gap-4 bg-surface-dark px-6 py-4 text-white">
        <div>
          <p className="text-sm font-semibold">Sales Dashboard</p>
          <p className="text-xs text-white/50">Signed in as {session?.username ?? 'dev-user'} · {session?.companyDb}</p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
            className="rounded-lg border border-white/10 bg-white/10 px-2 py-1.5 text-xs text-white outline-none [color-scheme:dark]"
          />
          <span className="text-xs text-white/50">to</span>
          <input
            type="date"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="rounded-lg border border-white/10 bg-white/10 px-2 py-1.5 text-xs text-white outline-none [color-scheme:dark]"
          />
          <button
            onClick={() => setAppliedRange({ from, to })}
            className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-semibold hover:bg-brand-500"
          >
            Apply
          </button>
        </div>
      </div>
 
      <div className="space-y-6 p-6">
        {error && (
          <p className="rounded-xl border border-accent-rose/30 bg-rose-50 p-4 text-sm text-accent-rose">{error}</p>
        )}
 
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Customers" value={customerCount !== null ? formatNumber(customerCount) : '—'} icon={Users} tint="brand" />
          <StatCard
            label="Invoices in range"
            value={formatNumber(invoices.length)}
            icon={FileText}
            tint="purple"
          />
          <StatCard label="Total invoiced" value={money(totalInvoiced)} icon={DollarSign} tint="green" />
          <StatCard label="Avg. invoice value" value={money(avgInvoice)} icon={Receipt} tint="amber" />
        </div>
 
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="card p-5 xl:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <p className="text-sm font-semibold text-ink-900">Sales Analytics</p>
                <p className="text-xs text-ink-500">Invoiced vs. cancelled document totals, by month</p>
              </div>
            </div>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={monthlySeries}>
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
                  <Bar dataKey="invoiced" name="Invoiced" fill="#4f46e5" radius={[6, 6, 0, 0]} />
                  <Bar dataKey="cancelled" name="Cancelled" fill="#f59e0b" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            {!loading && monthlySeries.length === 0 && (
              <p className="pt-2 text-center text-sm text-ink-500">No invoices returned for this date range.</p>
            )}
          </div>
 
          <div className="card p-5">
            <p className="text-sm font-semibold text-ink-900">Customer Share of Invoiced Total</p>
            <p className="mb-2 text-xs text-ink-500">Top customers by invoice total in range</p>
            <div className="h-56">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={donutData} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
                    {donutData.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v: number) => money(v)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 space-y-1.5">
              {donutData.map((d) => (
                <div key={d.name} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-ink-700">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: d.color }} />
                    {d.name}
                  </span>
                  <span className="text-ink-500">{((d.value / donutTotal) * 100).toFixed(1)}%</span>
                </div>
              ))}
              {donutData.length === 0 && <p className="text-center text-xs text-ink-500">No data in range.</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
 