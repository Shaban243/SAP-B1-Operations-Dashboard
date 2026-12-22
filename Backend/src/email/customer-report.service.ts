import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SalesService } from '../sales/sales.service';

/**
 * Builds the "Customer tab dashboard" as an email: the same KPI cards, Sales Analytics (monthly),
 * Invoice Analytics and Customer List that the Customer tab shows, computed with the same rules.
 *
 * Email programs do not run JavaScript and many block SVG, so the charts are drawn with plain
 * HTML tables and coloured bars, which display in Outlook, Gmail and phone mail apps alike.
 */

export type ReportPeriod = 'ytd' | 'mtd' | 'last30' | 'today';

export interface CustomerReport {
  subject: string;
  html: string;
  csv: string;
  from: string;
  to: string;
  summary: { customers: number; invoices: number; invoiced: number; pending: number | null; currency: string };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const COLORS = { received: '#22c55e', pending: '#f59e0b', invoiced: '#4f46e5', cancelled: '#f43f5e', brand: '#4f46e5' };

type Row = Record<string, unknown>;

function isCancelled(raw: unknown): boolean {
  if (raw === true) return true;
  const v = String(raw ?? '').trim().toLowerCase();
  return v === 'tyes' || v === 'yes' || v === 'y' || v === 'true';
}

function paidOf(inv: Row): number | null {
  const raw = inv.PaidToDate;
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function csvCell(v: unknown): string {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const fmtNum = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(n));

function fmtDate(v: unknown): string {
  if (!v) return '—';
  const d = new Date(String(v));
  return Number.isNaN(d.getTime())
    ? String(v)
    : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

/** Today's date (YYYY-MM-DD) in the given time zone. */
export function todayIn(timeZone: string, now = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export function periodRange(period: ReportPeriod, timeZone: string, now = new Date()): { from: string; to: string; label: string } {
  const to = todayIn(timeZone, now);
  if (period === 'today') return { from: to, to, label: 'Today' };
  if (period === 'mtd') return { from: `${to.slice(0, 8)}01`, to, label: 'Month to date' };
  if (period === 'last30') {
    const d = new Date(`${to}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 29);
    return { from: d.toISOString().slice(0, 10), to, label: 'Last 30 days' };
  }
  return { from: `${to.slice(0, 4)}-01-01`, to, label: 'Year to date' };
}

@Injectable()
export class CustomerReportService {
  constructor(private readonly sales: SalesService, private readonly config: ConfigService) {}

  async build(period: ReportPeriod, timeZone: string): Promise<CustomerReport> {
    const range = periodRange(period, timeZone);
    const [customersRes, invoicesRes] = await Promise.all([
      this.sales.customers(5000),
      this.sales.invoices(range.from, range.to, 5000),
    ]);
    return renderCustomerReport(
      customersRes.items as Row[],
      invoicesRes.items as Row[],
      { ...range, truncated: Boolean(invoicesRes.truncated), generatedAt: new Date(), timeZone, appName: this.config.get<string>('APP_NAME') },
    );
  }
}

/** Pure function so it can be tested without SAP. */
export function renderCustomerReport(
  customers: Row[],
  invoices: Row[],
  opts: { from: string; to: string; label: string; truncated: boolean; generatedAt: Date; timeZone: string; appName?: string },
): CustomerReport {
  // Currency: most common DocCurrency (SAP local currency, e.g. PKR).
  const counts = new Map<string, number>();
  for (const inv of invoices) {
    const c = String(inv.DocCurrency ?? '').trim();
    if (c) counts.set(c, (counts.get(c) ?? 0) + 1);
  }
  const currency = counts.size ? [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0] : 'PKR';
  const mixedCurrency = counts.size > 1;
  const money = (v: number) => `${currency} ${fmtNum(v)}`;
  const short = (v: number) => {
    const abs = Math.abs(v);
    if (abs >= 1_000_000) return `${currency} ${(v / 1_000_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
    if (abs >= 1_000) return `${currency} ${(v / 1_000).toLocaleString('en-US', { maximumFractionDigits: 1 })}K`;
    return money(v);
  };

  const hasPaid = invoices.some((i) => paidOf(i) !== null);

  // Totals
  let invoiced = 0, received = 0, cancelledAmt = 0, activeCount = 0;
  for (const inv of invoices) {
    const amount = Number(inv.DocTotal) || 0;
    if (isCancelled(inv.Cancelled ?? inv.Canceled)) { cancelledAmt += amount; continue; }
    activeCount++;
    invoiced += amount;
    received += paidOf(inv) ?? 0;
  }
  const pending = Math.max(0, invoiced - received);
  const avg = activeCount ? invoiced / activeCount : 0;

  // Monthly
  const buckets = new Map<string, { month: string; received: number; pending: number; invoiced: number; cancelled: number }>();
  for (const inv of invoices) {
    const d = new Date(String(inv.DocDate));
    if (Number.isNaN(d.getTime())) continue;
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth()).padStart(2, '0')}`;
    const b = buckets.get(key) ?? { month: `${MONTHS[d.getUTCMonth()]} ${String(d.getUTCFullYear()).slice(2)}`, received: 0, pending: 0, invoiced: 0, cancelled: 0 };
    const amount = Number(inv.DocTotal) || 0;
    if (isCancelled(inv.Cancelled ?? inv.Canceled)) b.cancelled += amount;
    else {
      b.invoiced += amount;
      const paid = paidOf(inv) ?? 0;
      b.received += paid;
      b.pending += Math.max(0, amount - paid);
    }
    buckets.set(key, b);
  }
  const monthly = [...buckets.entries()].sort(([a], [b]) => (a > b ? 1 : -1)).map(([, v]) => v);

  // Per customer
  const byCode = new Map<string, { count: number; invoiced: number; due: number; last: string | null }>();
  for (const inv of invoices) {
    if (isCancelled(inv.Cancelled ?? inv.Canceled)) continue;
    const code = String(inv.CardCode ?? '');
    const amount = Number(inv.DocTotal) || 0;
    const paid = paidOf(inv) ?? 0;
    const cur = byCode.get(code) ?? { count: 0, invoiced: 0, due: 0, last: null };
    cur.count++;
    cur.invoiced += amount;
    cur.due += Math.max(0, amount - paid);
    if (!cur.last || String(inv.DocDate) > cur.last) cur.last = String(inv.DocDate);
    byCode.set(code, cur);
  }
  // Customers that have invoices but are missing from the BusinessPartners list still count.
  const names = new Map<string, string>();
  for (const c of customers) names.set(String(c.CardCode), String(c.CardName ?? ''));
  for (const inv of invoices) if (!names.has(String(inv.CardCode))) names.set(String(inv.CardCode), String(inv.CardName ?? ''));
  const rows = [...names.entries()].map(([code, name]) => {
    const s = byCode.get(code);
    return { code, name, count: s?.count ?? 0, invoiced: s?.invoiced ?? 0, due: hasPaid ? s?.due ?? 0 : null, last: s?.last ?? null };
  });
  const activeCustomers = rows.filter((r) => r.count > 0).length;
  // Same rule as the Customer List on the tab: invoiced customers with an amount still due.
  const withBalances = rows
    .filter((r) => r.count > 0 && r.invoiced > 0 && (hasPaid ? (r.due ?? 0) > 0 : true) && Boolean(r.last))
    .sort((a, b) => b.invoiced - a.invoiced);

  /* ------------------------------ HTML ------------------------------ */
  const font = "font-family:Segoe UI,Arial,Helvetica,sans-serif;";
  const card = (label: string, value: string, foot: string, color: string, progress: number) => `
    <td width="25%" valign="top" style="padding:6px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
        <tr><td style="padding:14px 16px 4px;${font}font-size:13px;font-weight:600;color:#0f172a;">${esc(label)}</td></tr>
        <tr><td style="padding:0 16px;${font}font-size:20px;font-weight:700;color:${color};">${esc(value)}</td></tr>
        <tr><td style="padding:10px 16px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f7;border-radius:4px;"><tr>
            ${progress > 0 ? `<td width="${Math.max(1, Math.round(Math.min(1, progress) * 100))}%" style="background:${color};height:6px;line-height:6px;font-size:0;border-radius:4px;">&nbsp;</td>` : ''}
            ${progress < 1 ? `<td style="height:6px;line-height:6px;font-size:0;">&nbsp;</td>` : ''}
          </tr></table>
        </td></tr>
        <tr><td style="padding:8px 16px 14px;${font}font-size:11px;color:#64748b;">${esc(foot)}</td></tr>
      </table>
    </td>`;

  const kpis = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      ${card('Amount Due', hasPaid ? short(pending) : '—', hasPaid ? `${invoiced ? ((pending / invoiced) * 100).toFixed(1) : '0.0'}% of invoiced still open` : 'Add PaidToDate to SAP_INVOICES_SELECT', '#f59e0b', hasPaid && invoiced ? pending / invoiced : 0)}
      ${card('Customers', fmtNum(customers.length), `${fmtNum(activeCustomers)} invoiced in range`, COLORS.brand, customers.length ? activeCustomers / customers.length : 0)}
      ${card('Invoices', fmtNum(activeCount), `${fmtNum(invoices.length - activeCount)} cancelled in range`, '#16a34a', invoices.length ? activeCount / invoices.length : 0)}
      ${card('Amount Invoiced', short(invoiced), `Avg. invoice ${short(avg)}`, '#7c3aed', hasPaid && invoiced ? received / invoiced : 1)}
    </tr></table>`;

  const figure = (label: string, value: string, color: string) =>
    `<td style="padding:4px 8px;${font}"><div style="font-size:11px;color:#64748b;">${esc(label)}</div><div style="font-size:16px;font-weight:700;color:${color};">${esc(value)}</div></td>`;

  const seriesA = hasPaid ? { key: 'received' as const, name: 'Received', color: COLORS.received } : { key: 'invoiced' as const, name: 'Invoiced', color: COLORS.invoiced };
  const seriesB = hasPaid ? { key: 'pending' as const, name: 'Pending', color: COLORS.pending } : { key: 'cancelled' as const, name: 'Cancelled', color: COLORS.cancelled };
  const maxMonth = Math.max(1, ...monthly.map((m) => m[seriesA.key] + m[seriesB.key]));
  const bar = (value: number, color: string) => {
    const pct = Math.round((value / maxMonth) * 100);
    return pct > 0 ? `<td width="${pct}%" style="background:${color};height:14px;line-height:14px;font-size:0;">&nbsp;</td>` : '';
  };
  const monthlyRows = monthly.length
    ? monthly.map((m) => {
        const total = m[seriesA.key] + m[seriesB.key];
        const rest = 100 - Math.round((m[seriesA.key] / maxMonth) * 100) - Math.round((m[seriesB.key] / maxMonth) * 100);
        return `<tr>
          <td style="padding:4px 8px 4px 0;${font}font-size:12px;color:#475569;white-space:nowrap;" width="60">${esc(m.month)}</td>
          <td style="padding:4px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
            ${bar(m[seriesA.key], seriesA.color)}${bar(m[seriesB.key], seriesB.color)}${rest > 0 ? `<td width="${rest}%" style="font-size:0;">&nbsp;</td>` : ''}
          </tr></table></td>
          <td style="padding:4px 0 4px 8px;${font}font-size:12px;color:#0f172a;text-align:right;white-space:nowrap;" width="150">${esc(short(m[seriesA.key]))} / ${esc(short(m[seriesB.key]))}</td>
          <td style="padding:4px 0 4px 8px;${font}font-size:12px;color:#64748b;text-align:right;white-space:nowrap;" width="90">${esc(short(total))}</td>
        </tr>`;
      }).join('')
    : `<tr><td style="padding:12px;${font}font-size:13px;color:#64748b;text-align:center;">No invoices in this period.</td></tr>`;

  const legend = (name: string, color: string) =>
    `<span style="display:inline-block;width:10px;height:10px;background:${color};border-radius:5px;margin-right:4px;"></span><span style="${font}font-size:12px;color:#475569;margin-right:14px;">${esc(name)}</span>`;

  const salesAnalytics = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
      <tr><td style="padding:16px 18px 8px;${font}font-size:15px;font-weight:600;color:#0f172a;border-bottom:1px solid #eef2f7;">Sales Analytics <span style="font-size:11px;font-weight:400;color:#64748b;">· Monthly</span></td></tr>
      <tr><td style="padding:10px 10px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        ${figure('Total Sales', short(invoiced), '#3b82f6')}
        ${figure('Received', hasPaid ? short(received) : '—', '#22c55e')}
        ${figure('Pending', hasPaid ? short(pending) : '—', '#f59e0b')}
        ${figure('Cancelled', short(cancelledAmt), '#f43f5e')}
      </tr></table></td></tr>
      <tr><td style="padding:12px 18px 4px;">${legend(seriesA.name, seriesA.color)}${legend(seriesB.name, seriesB.color)}</td></tr>
      <tr><td style="padding:4px 18px 16px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${monthlyRows}</table></td></tr>
    </table>`;

  // Invoice Analytics: the tab's donut, drawn as one split bar with percentages.
  const slices = (hasPaid
    ? [
        { name: 'Received', value: received, color: COLORS.received },
        { name: 'Pending', value: pending, color: COLORS.pending },
        { name: 'Cancelled', value: cancelledAmt, color: COLORS.cancelled },
      ]
    : [
        { name: 'Invoiced', value: invoiced, color: COLORS.invoiced },
        { name: 'Cancelled', value: cancelledAmt, color: COLORS.cancelled },
      ]).filter((s) => s.value > 0);
  const sliceTotal = slices.reduce((s, x) => s + x.value, 0) || 1;
  const invoiceAnalytics = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
      <tr><td style="padding:16px 18px 8px;${font}font-size:15px;font-weight:600;color:#0f172a;border-bottom:1px solid #eef2f7;">Invoice Analytics <span style="font-size:11px;font-weight:400;color:#64748b;">· In range</span></td></tr>
      <tr><td style="padding:14px 18px 6px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-radius:6px;"><tr>
          ${slices.length ? slices.map((s) => `<td width="${Math.max(1, Math.round((s.value / sliceTotal) * 100))}%" style="background:${s.color};height:22px;${font}font-size:11px;color:#fff;text-align:center;font-weight:600;">${((s.value / sliceTotal) * 100).toFixed(1)}%</td>`).join('') : `<td style="${font}font-size:13px;color:#64748b;text-align:center;">No invoice data in range.</td>`}
        </tr></table>
      </td></tr>
      <tr><td style="padding:6px 10px 4px;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
        ${(hasPaid
          ? [
              { name: 'Invoiced', value: invoiced, color: COLORS.invoiced },
              { name: 'Received', value: received, color: COLORS.received },
              { name: 'Pending', value: pending, color: COLORS.pending },
              { name: 'Cancelled', value: cancelledAmt, color: COLORS.cancelled },
            ]
          : [
              { name: 'Invoiced', value: invoiced, color: COLORS.invoiced },
              { name: 'Cancelled', value: cancelledAmt, color: COLORS.cancelled },
              { name: 'Avg. invoice', value: avg, color: '#64748b' },
            ]).map((d) => figure(d.name, short(d.value), d.color)).join('')}
      </tr></table></td></tr>
      <tr><td style="padding:2px 18px 14px;${font}font-size:11px;color:#64748b;">Share of ${esc(short(sliceTotal === 1 && !slices.length ? 0 : sliceTotal))} across ${fmtNum(invoices.length)} invoices</td></tr>
    </table>`;

  const th = (t: string, right = false) =>
    `<th style="padding:8px 10px;${font}font-size:11px;font-weight:600;color:#64748b;text-transform:uppercase;text-align:${right ? 'right' : 'left'};border-bottom:1px solid #e2e8f0;background:#f8fafc;">${t}</th>`;
  const td = (t: string, right = false, extra = '') =>
    `<td style="padding:7px 10px;${font}font-size:12px;color:#0f172a;text-align:${right ? 'right' : 'left'};border-bottom:1px solid #f1f5f9;${extra}">${t}</td>`;
  const listRows = withBalances.length
    ? withBalances.map((r, i) => `<tr${i % 2 ? ' style="background:#fbfcfe;"' : ''}>
        ${td(`<b>${esc(r.code)}</b>`)}${td(esc(r.name))}${td(fmtNum(r.count), true)}${td(esc(money(r.invoiced)), true)}
        ${td(r.due === null ? '—' : esc(money(r.due)), true, r.due ? 'color:#d97706;font-weight:600;' : '')}${td(esc(fmtDate(r.last)))}
      </tr>`).join('')
    : `<tr><td colspan="6" style="padding:14px;${font}font-size:13px;color:#64748b;text-align:center;">No customers with balances in this period.</td></tr>`;
  const customerList = `
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;">
      <tr><td style="padding:16px 18px 10px;${font}font-size:15px;font-weight:600;color:#0f172a;">Customer List
        <span style="font-size:12px;font-weight:500;color:#4338ca;background:#eef2ff;border-radius:8px;padding:3px 8px;margin-left:8px;">${fmtNum(withBalances.length)} customers with balances</span></td></tr>
      <tr><td style="padding:0 8px 12px;">
        <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;">
          <thead><tr>${th('Card Code')}${th('Customer Name')}${th('Invoices', true)}${th('Invoiced', true)}${th('Amount Due', true)}${th('Last Invoice')}</tr></thead>
          <tbody>${listRows}</tbody>
        </table>
      </td></tr>
    </table>`;

  const notes: string[] = [];
  if (!hasPaid && invoices.length) notes.push('Received, Pending and Amount Due need SAP\'s PaidToDate field in SAP_INVOICES_SELECT; this report shows Invoiced vs Cancelled instead.');
  if (mixedCurrency) notes.push(`Invoices use more than one currency; totals are shown in ${currency} without conversion.`);
  if (opts.truncated) notes.push('SAP returned more invoices than the backend page limit; totals cover the first pages only.');

  const generated = new Intl.DateTimeFormat('en-GB', { timeZone: opts.timeZone, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true }).format(opts.generatedAt);
  const periodText = `${fmtDate(opts.from)} to ${fmtDate(opts.to)}`;
  const subject = `Customer Dashboard – ${opts.label} (${periodText})`;

  const html = `<!DOCTYPE html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f1f5f9;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;"><tr><td align="center" style="padding:20px 10px;">
<table role="presentation" width="900" cellpadding="0" cellspacing="0" style="max-width:900px;width:100%;">
  <tr><td style="padding:0 6px 14px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#4f46e5;border-radius:12px;"><tr>
      <td style="padding:18px 20px;${font}color:#ffffff;">
        <div style="font-size:12px;opacity:.85;">${esc(opts.appName ?? 'SAP B1 Operations Dashboard')}</div>
        <div style="font-size:22px;font-weight:700;margin-top:2px;">Customer Dashboard</div>
        <div style="font-size:13px;opacity:.9;margin-top:4px;">${esc(opts.label)}: ${esc(periodText)} · live from SAP Business One</div>
      </td>
      <td align="right" style="padding:18px 20px;${font}color:#ffffff;font-size:12px;opacity:.9;white-space:nowrap;">Generated<br><b>${esc(generated)}</b></td>
    </tr></table>
  </td></tr>
  <tr><td>${kpis}</td></tr>
  <tr><td style="padding:6px;">${salesAnalytics}</td></tr>
  <tr><td style="padding:6px;">${invoiceAnalytics}</td></tr>
  ${notes.length ? `<tr><td style="padding:6px;"><div style="background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:10px 14px;${font}font-size:12px;color:#92400e;">${notes.map(esc).join('<br>')}</div></td></tr>` : ''}
  <tr><td style="padding:6px;">${customerList}</td></tr>
  <tr><td style="padding:14px 6px;${font}font-size:11px;color:#94a3b8;text-align:center;">
    Sent automatically by the SAP B1 Operations Dashboard (Email Sync). The full customer list is attached as a CSV file you can open in Excel.
  </td></tr>
</table>
</td></tr></table>
</body></html>`;

  const csvLines = [
    ['Card Code', 'Customer Name', 'Invoices', `Invoiced (${currency})`, `Amount Due (${currency})`, 'Last Invoice'].map(csvCell).join(','),
    ...rows
      .sort((a, b) => b.invoiced - a.invoiced || a.code.localeCompare(b.code))
      .map((r) => [r.code, r.name, r.count, Math.round(r.invoiced * 100) / 100, r.due === null ? '' : Math.round(r.due * 100) / 100, r.last ? String(r.last).slice(0, 10) : ''].map(csvCell).join(',')),
  ];

  return {
    subject,
    html,
    csv: '\uFEFF' + csvLines.join('\r\n'),
    from: opts.from,
    to: opts.to,
    summary: { customers: customers.length, invoices: activeCount, invoiced, pending: hasPaid ? pending : null, currency },
  };
}
