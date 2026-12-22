import type { SapInvoice } from './api';

/**
 * SAP Business One's Service Layer typically represents the Canceled flag
 * as the strings "tYES"/"tNO", though this is exactly the kind of field
 * semantic to reconfirm against the metadata of a real SAP system. This helper accepts booleans and a few common string forms.
 */
export function isInvoiceCancelled(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  const v = String(raw ?? '').trim().toLowerCase();
  return v === 'tyes' || v === 'yes' || v === 'y' || v === 'true';
}

const MONTH_LABELS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

export interface MonthlyInvoiceTotals {
  month: string;
  invoiced: number;
  cancelled: number;
}

export function buildMonthlyInvoiceSeries(invoices: SapInvoice[]): MonthlyInvoiceTotals[] {
  const buckets = new Map<string, MonthlyInvoiceTotals>();
  for (const inv of invoices) {
    const d = new Date(inv.DocDate);
    if (Number.isNaN(d.getTime())) continue;
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth()).padStart(2, '0')}`; // padded so months sort correctly
    const label = `${MONTH_LABELS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`;
    const bucket = buckets.get(key) ?? { month: label, invoiced: 0, cancelled: 0 };
    const amount = Number(inv.DocTotal) || 0;
    if (isInvoiceCancelled(inv.Canceled)) bucket.cancelled += amount;
    else bucket.invoiced += amount;
    buckets.set(key, bucket);
  }
  return [...buckets.entries()].sort(([a], [b]) => (a > b ? 1 : -1)).map(([, v]) => v);
}

const DONUT_COLORS = ['#4f46e5', '#14b8a6', '#f59e0b', '#8b5cf6', '#f43f5e', '#64748b'];

export function topCustomersDonut(
  customers: { customerCode: string; customerName?: string; documentTotal: number }[],
  limit = 5,
) {
  const sorted = [...customers].sort((a, b) => b.documentTotal - a.documentTotal);
  const top = sorted.slice(0, limit);
  const rest = sorted.slice(limit);
  const restTotal = rest.reduce((sum, c) => sum + c.documentTotal, 0);
  const slices = top.map((c, i) => ({
    name: c.customerName ?? c.customerCode,
    value: c.documentTotal,
    color: DONUT_COLORS[i % DONUT_COLORS.length],
  }));
  if (restTotal > 0) slices.push({ name: 'Other', value: restTotal, color: '#cbd5e1' });
  return slices;
}
