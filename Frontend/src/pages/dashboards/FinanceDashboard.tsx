import {
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CreditCard, Landmark, Percent, Scale } from 'lucide-react';
import StatCard from '../../components/StatCard';
import Gauge from '../../components/Gauge';
import { SampleBadge, SampleNotice } from '../../components/SampleNotice';
import Topbar from '../../components/Topbar';
import { financeAging, financeSummary, profitAndLoss, workingCapital } from '../../lib/mockData';
import { formatCompactNumber, formatCurrency } from '../../lib/format';
 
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
 
export default function FinanceDashboard() {
  return (
    <div>
      <Topbar title="Financial Management" subtitle="Receivables, payables and working-capital overview" />
 
      <div className="space-y-6 p-6">
        <SampleNotice>
          This page is a design preview. Its figures are fixed samples from <code>src/lib/mockData.ts</code> and are not
          read through the API like the other pages.
        </SampleNotice>
 
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard label="Total Accounts Receivable" value={money(financeSummary.totalReceivable)} icon={Landmark} tint="brand" />
          <StatCard label="Total Accounts Payable" value={money(financeSummary.totalPayable)} icon={CreditCard} tint="rose" />
          <StatCard label="Equity Ratio" value={`${financeSummary.equityRatio}%`} icon={Percent} tint="teal" />
          <StatCard label="Debt / Equity" value={`${financeSummary.debtEquity}`} icon={Scale} tint="purple" />
 
          <div className="card p-5 sm:col-span-2 xl:col-span-1">
            <p className="text-sm font-semibold text-ink-900">AR / AP Aging</p>
            <SampleBadge />
            <div className="mt-2 h-32">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={financeAging}>
                  <XAxis dataKey="bucket" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v: number) => money(v)} />
                  <Bar dataKey="receivable" fill="#4f46e5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="payable" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
 
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Gauge label="Current Ratio" value={financeSummary.currentRatio.value} max={financeSummary.currentRatio.max} displayValue={`${financeSummary.currentRatio.value}`} color="#4f46e5" />
          <Gauge label="DSI (Days Sales Inventory)" value={financeSummary.dsi.value} max={financeSummary.dsi.max} displayValue={`${financeSummary.dsi.value} Days`} color="#f59e0b" />
          <Gauge label="DSO (Days Sales Outstanding)" value={financeSummary.dso.value} max={financeSummary.dso.max} displayValue={`${financeSummary.dso.value} Days`} color="#f43f5e" />
          <Gauge label="DPO (Days Payable Outstanding)" value={financeSummary.dpo.value} max={financeSummary.dpo.max} displayValue={`${financeSummary.dpo.value} Days`} color="#22c55e" />
        </div>
 
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div className="card p-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-ink-900">Net Working Capital vs Gross Working Capital</p>
              <SampleBadge />
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={workingCapital}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tickFormatter={(v) => formatCompactNumber(Number(v))} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v: number) => money(v)} />
                  <Legend />
                  <Line type="monotone" dataKey="net" name="Net Working Capital" stroke="#f59e0b" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="gross" name="Gross Working Capital" stroke="#4f46e5" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
 
          <div className="card p-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-ink-900">Profit &amp; Loss Summary</p>
              <SampleBadge />
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={profitAndLoss}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="month" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis yAxisId="left" tickFormatter={(v) => formatCompactNumber(Number(v))} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis yAxisId="right" orientation="right" tickFormatter={(v) => formatCompactNumber(Number(v))} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip formatter={(v: number) => money(v)} />
                  <Legend />
                  <Bar yAxisId="left" dataKey="sales" name="Sales" stackId="pl" fill="#4f46e5" radius={[0, 0, 0, 0]} />
                  <Bar yAxisId="left" dataKey="cogs" name="COGS" stackId="pl" fill="#f59e0b" radius={[0, 0, 0, 0]} />
                  <Bar yAxisId="left" dataKey="oe" name="Operating Exp." stackId="pl" fill="#22c55e" radius={[4, 4, 0, 0]} />
                  <Line yAxisId="right" type="monotone" dataKey="profit" name="Profit" stroke="#0f172a" strokeWidth={2} dot={false} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
 