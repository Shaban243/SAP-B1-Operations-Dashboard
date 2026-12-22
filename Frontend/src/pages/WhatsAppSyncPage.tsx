import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  History,
  Loader2,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  Trash2,
  Users,
} from 'lucide-react';
import Topbar from '../components/Topbar';
import { backendApi } from '../lib/api';
import { APP_NAME } from '../lib/brand';
import { useSampleData } from '../lib/appMode';

/**
 * WhatsApp Sync
 *
 * Builds a short report from live SAP data (through the existing backend endpoints) and sends it with
 * WhatsApp's free "click to chat" links (https://wa.me/<number>?text=...). WhatsApp Desktop or WhatsApp Web
 * opens with the message already typed for the chosen contact, and the user presses Send there.
 * No WhatsApp API account, token or billing is needed, and nothing is sent without the user pressing Send.
 */

type ReportKey = 'sales' | 'purchase' | 'grpo' | 'lowstock' | 'vendors';

interface Recipient {
  id: string;
  name: string;
  phone: string;
}

interface LogEntry {
  at: string;
  to: string;
  reports: string[];
}

const REPORTS: { key: ReportKey; label: string; hint: string; usesDates: boolean }[] = [
  { key: 'sales', label: 'Sales summary', hint: 'A/R invoices: count, total and top 5 customers', usesDates: true },
  { key: 'purchase', label: 'Purchase orders', hint: 'PO count and value, open and overdue POs', usesDates: true },
  { key: 'grpo', label: 'Overdue GRPO', hint: 'Open goods receipts not yet invoiced, most overdue first', usesDates: false },
  { key: 'lowstock', label: 'Low stock', hint: 'Items at or below their SAP minimum level', usesDates: false },
  { key: 'vendors', label: 'Vendor balances', hint: 'Total owed to vendors and the top 10', usesDates: false },
];

const RECIPIENTS_KEY = 'opsdashboard.whatsapp.recipients';
const LOG_KEY = 'opsdashboard.whatsapp.log';
const SELECTED_KEY = 'opsdashboard.whatsapp.reports';
const DESKTOP_KEY = 'opsdashboard.whatsapp.desktopApp';
/** Long links can fail to open in WhatsApp, so warn above this many characters. */
const SOFT_LIMIT = 3500;

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

/** Digits only, in international format without "+". A Pakistani local number (03xx...) becomes 923xx... */
export function normalizePhone(input: string): string {
  let digits = input.replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.length === 11 && digits.startsWith('03')) digits = `92${digits.slice(1)}`;
  return digits;
}

const isoDate = (d: Date) => {
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};

const fmtNum = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(n));
const fmtQty = (n: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(n);
const fmtDate = (v?: string) => {
  if (!v) return '-';
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? v : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};
const isCancelled = (v: unknown) => v === true || v === 'tYES' || v === 'Y';
const trim = (s: string, n = 32) => (s && s.length > n ? `${s.slice(0, n - 1)}…` : s || '-');

/** "PKR 1,234,567" or "PKR 1,000 + USD 50" when a list holds more than one currency. */
function moneyByCurrency(rows: { amount: number; currency?: string }[]): string {
  const totals = new Map<string, number>();
  for (const r of rows) {
    const cur = r.currency || '';
    totals.set(cur, (totals.get(cur) ?? 0) + (Number(r.amount) || 0));
  }
  if (totals.size === 0) return '0';
  return [...totals.entries()].map(([cur, total]) => `${cur ? `${cur} ` : ''}${fmtNum(total)}`).join(' + ');
}

function describeError(err: any): string {
  const raw = err?.response?.data?.message ?? err?.message ?? 'Request failed';
  const msg = Array.isArray(raw) ? raw.join(', ') : String(raw);
  if (!err?.response) return `${msg}. Cannot reach the backend; check that it is running.`;
  return `${msg} (${err.response.status})`;
}

async function buildSection(key: ReportKey, from: string, to: string): Promise<string> {
  const period = `${fmtDate(from)} to ${fmtDate(to)}`;

  if (key === 'sales') {
    const res = await backendApi.invoices(from, to, 5000);
    const live = res.items.filter((i) => !isCancelled(i.Canceled));
    const byCustomer = new Map<string, { name: string; total: number; currency: string }>();
    for (const inv of live) {
      const k = inv.CardCode;
      const cur = byCustomer.get(k) ?? { name: inv.CardName || inv.CardCode, total: 0, currency: inv.DocCurrency };
      cur.total += Number(inv.DocTotal) || 0;
      byCustomer.set(k, cur);
    }
    const top = [...byCustomer.values()].sort((a, b) => b.total - a.total).slice(0, 5);
    const lines = [
      `*📈 Sales summary* (${period})`,
      `Invoices: ${fmtNum(live.length)}${res.items.length !== live.length ? ` (+${res.items.length - live.length} cancelled)` : ''}`,
      `Invoiced: *${moneyByCurrency(live.map((i) => ({ amount: i.DocTotal, currency: i.DocCurrency })))}*`,
      `Customers billed: ${fmtNum(byCustomer.size)}`,
    ];
    if (top.length) {
      lines.push('_Top customers:_');
      top.forEach((c, i) => lines.push(`${i + 1}. ${trim(c.name)}: ${c.currency} ${fmtNum(c.total)}`));
    }
    if (res.truncated) lines.push('_(first 5,000 invoices only)_');
    return lines.join('\n');
  }

  if (key === 'purchase') {
    const res = await backendApi.purchaseOrders(from, to, 5000);
    const live = res.items.filter((p) => p.Status !== 'Cancelled');
    const open = live.filter((p) => p.Status === 'Open');
    const overdue = live.filter((p) => p.Status === 'Overdue');
    const lines = [
      `*🛒 Purchase orders* (${period})`,
      `POs: ${fmtNum(live.length)}, value *${moneyByCurrency(live.map((p) => ({ amount: p.DocTotal, currency: p.DocCurrency })))}*`,
      `Open: ${fmtNum(open.length)} | Overdue: ${fmtNum(overdue.length)} | Closed: ${fmtNum(live.filter((p) => p.Status === 'Closed').length)}`,
    ];
    if (overdue.length) {
      lines.push('_Overdue POs:_');
      overdue
        .sort((a, b) => String(a.DocDueDate ?? '').localeCompare(String(b.DocDueDate ?? '')))
        .slice(0, 8)
        .forEach((p) => lines.push(`• PO ${p.DocNum} ${trim(p.CardName, 26)}, due ${fmtDate(p.DocDueDate)}, ${p.DocCurrency} ${fmtNum(p.DocTotal)}`));
      if (overdue.length > 8) lines.push(`…and ${overdue.length - 8} more`);
    }
    return lines.join('\n');
  }

  if (key === 'grpo') {
    const res = await backendApi.openGrpos(5000);
    const overdue = res.items.filter((g) => g.Status === 'Overdue').sort((a, b) => b.DaysOverdue - a.DaysOverdue);
    const lines = [
      '*📦 Open GRPO (not yet invoiced)*',
      `Open: ${fmtNum(res.items.length)}, value ${moneyByCurrency(res.items.map((g) => ({ amount: g.DocTotal, currency: g.DocCurrency })))}`,
      `Overdue: *${fmtNum(overdue.length)}*, value ${moneyByCurrency(overdue.map((g) => ({ amount: g.DocTotal, currency: g.DocCurrency })))}`,
    ];
    if (overdue.length) {
      lines.push('_Most overdue:_');
      overdue
        .slice(0, 10)
        .forEach((g) => lines.push(`• GRPO ${g.DocNum} ${trim(g.CardName, 26)}, ${g.DaysOverdue} days, ${g.DocCurrency} ${fmtNum(g.DocTotal)}`));
      if (overdue.length > 10) lines.push(`…and ${overdue.length - 10} more`);
    }
    return lines.join('\n');
  }

  if (key === 'lowstock') {
    const res = await backendApi.inventoryLowStock(5000);
    const rows = [...res.items].sort((a, b) => b.Shortage - a.Shortage);
    const lines = ['*⚠️ Low stock*', `Items at or below minimum: *${fmtNum(rows.length)}*`];
    rows.slice(0, 15).forEach((r) =>
      lines.push(
        `• ${trim(r.ItemName || r.ItemCode, 30)}${r.Warehouse && r.Warehouse !== 'All' ? ` (${r.Warehouse})` : ''}: ${fmtQty(r.QuantityOnStock)} / min ${fmtQty(r.MinInventory)}${r.InventoryUOM ? ` ${r.InventoryUOM}` : ''}`,
      ),
    );
    if (rows.length > 15) lines.push(`…and ${rows.length - 15} more`);
    return lines.join('\n');
  }

  // vendors
  const res = await backendApi.vendors(5000);
  const owed = res.items.filter((v) => (v.OpenBalance ?? 0) > 0).sort((a, b) => (b.OpenBalance ?? 0) - (a.OpenBalance ?? 0));
  const total = owed.reduce((s, v) => s + (v.OpenBalance ?? 0), 0);
  const lines = ['*🏭 Vendor balances*', `Vendors with a balance: ${fmtNum(owed.length)}`, `Total payable: *${fmtNum(total)}*`];
  if (res.balanceField === null) lines.push('_(SAP did not return balances)_');
  if (owed.length) {
    lines.push('_Top 10 payables:_');
    owed.slice(0, 10).forEach((v, i) => lines.push(`${i + 1}. ${trim(v.CardName)}: ${fmtNum(v.OpenBalance ?? 0)}`));
  }
  return lines.join('\n');
}

export default function WhatsAppSyncPage() {
  const sample = useSampleData();
  const today = new Date();
  const [from, setFrom] = useState(isoDate(new Date(today.getFullYear(), today.getMonth(), 1)));
  const [to, setTo] = useState(isoDate(today));
  const [selected, setSelected] = useState<ReportKey[]>(() => readJson<ReportKey[]>(SELECTED_KEY, ['sales', 'grpo', 'lowstock']));
  const [recipients, setRecipients] = useState<Recipient[]>(() => readJson<Recipient[]>(RECIPIENTS_KEY, []));
  const [log, setLog] = useState<LogEntry[]>(() => readJson<LogEntry[]>(LOG_KEY, []));
  const [useDesktop, setUseDesktop] = useState<boolean>(() => readJson<boolean>(DESKTOP_KEY, false));
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [builtAt, setBuiltAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  useEffect(() => window.localStorage.setItem(RECIPIENTS_KEY, JSON.stringify(recipients)), [recipients]);
  useEffect(() => window.localStorage.setItem(LOG_KEY, JSON.stringify(log.slice(0, 50))), [log]);
  useEffect(() => window.localStorage.setItem(SELECTED_KEY, JSON.stringify(selected)), [selected]);
  useEffect(() => window.localStorage.setItem(DESKTOP_KEY, JSON.stringify(useDesktop)), [useDesktop]);

  const needsDates = useMemo(() => REPORTS.some((r) => r.usesDates && selected.includes(r.key)), [selected]);

  function toggle(key: ReportKey) {
    setSelected((prev) => (prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]));
  }

  async function generate() {
    if (!selected.length) return;
    setLoading(true);
    setErrors([]);
    const order = REPORTS.filter((r) => selected.includes(r.key));
    const results = await Promise.allSettled(order.map((r) => buildSection(r.key, from, to)));
    const sections: string[] = [];
    const errs: string[] = [];
    results.forEach((res, i) => {
      if (res.status === 'fulfilled') sections.push(res.value);
      else {
        errs.push(`${order[i].label}: ${describeError(res.reason)}`);
        sections.push(`*${order[i].label}*\n_(could not load from SAP)_`);
      }
    });
    const stamp = new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    setMessage([`*${APP_NAME}: update*`, `_${stamp}_`, '', sections.join('\n\n'), '', sample ? '_Sample message with made-up data_' : '_Sent from the SAP dashboard_'].join('\n'));
    setBuiltAt(stamp);
    setErrors(errs);
    setLoading(false);
  }

  function addRecipient() {
    const phone = normalizePhone(newPhone);
    if (phone.length < 10 || phone.length > 15) {
      setPhoneError('Enter the number with country code, e.g. +92 300 1234567');
      return;
    }
    setRecipients((prev) => [...prev, { id: newId(), name: newName.trim() || `+${phone}`, phone }]);
    setNewName('');
    setNewPhone('');
    setPhoneError(null);
  }

  function linkFor(phone: string | null): string {
    const text = encodeURIComponent(message);
    if (useDesktop) return `whatsapp://send?${phone ? `phone=${phone}&` : ''}text=${text}`;
    return phone ? `https://wa.me/${phone}?text=${text}` : `https://wa.me/?text=${text}`;
  }

  function send(r: Recipient | null) {
    if (!message.trim()) return;
    window.open(linkFor(r?.phone ?? null), '_blank', 'noopener');
    const reports = REPORTS.filter((x) => selected.includes(x.key)).map((x) => x.label);
    setLog((prev) => [{ at: new Date().toISOString(), to: r ? `${r.name} (+${r.phone})` : 'Chosen in WhatsApp (contact or group)', reports }, ...prev].slice(0, 50));
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
    }
  }

  const tooLong = message.length > SOFT_LIMIT;

  return (
    <div className="flex flex-col">
      <Topbar title="WhatsApp Sync" subtitle="Send a business summary to WhatsApp contacts and groups" />

      <div className="grid gap-6 p-6 xl:grid-cols-3">
        {/* Left: reports + recipients */}
        <div className="flex flex-col gap-6 xl:col-span-1">
          <div className="card p-5">
            <h2 className="mb-1 text-sm font-semibold text-ink-900">1. Choose what to send</h2>
            <p className="mb-4 text-xs text-ink-500">The latest data is read when you press Generate.</p>
            <div className="space-y-2">
              {REPORTS.map((r) => (
                <label
                  key={r.key}
                  className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 transition-colors ${
                    selected.includes(r.key) ? 'border-[#25D366]/60 bg-[#25D366]/5' : 'border-ink-300/50 hover:bg-surface-muted'
                  }`}
                >
                  <input type="checkbox" className="mt-0.5 accent-[#25D366]" checked={selected.includes(r.key)} onChange={() => toggle(r.key)} />
                  <span>
                    <span className="block text-sm font-medium text-ink-900">{r.label}</span>
                    <span className="block text-xs text-ink-500">{r.hint}</span>
                  </span>
                </label>
              ))}
            </div>

            <div className={`mt-4 grid grid-cols-2 gap-3 ${needsDates ? '' : 'opacity-50'}`}>
              <label className="text-xs text-ink-500">
                From
                <input type="date" value={from} max={to} disabled={!needsDates} onChange={(e) => setFrom(e.target.value)} className="mt-1 w-full rounded-lg border border-ink-300/60 px-2 py-1.5 text-sm text-ink-900" />
              </label>
              <label className="text-xs text-ink-500">
                To
                <input type="date" value={to} min={from} disabled={!needsDates} onChange={(e) => setTo(e.target.value)} className="mt-1 w-full rounded-lg border border-ink-300/60 px-2 py-1.5 text-sm text-ink-900" />
              </label>
            </div>
            {!needsDates && <p className="mt-1 text-[11px] text-ink-500">Dates apply to Sales and Purchase orders only.</p>}

            <button
              onClick={() => void generate()}
              disabled={loading || !selected.length}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:opacity-50"
            >
              {loading ? <Loader2 size={16} className="animate-spin" /> : <RefreshCw size={16} />}
              {loading ? 'Reading data…' : message ? 'Regenerate message' : 'Generate message'}
            </button>
          </div>

          <div className="card p-5">
            <h2 className="mb-1 flex items-center gap-2 text-sm font-semibold text-ink-900">
              <Users size={16} /> Recipients
            </h2>
            <p className="mb-3 text-xs text-ink-500">Saved on this computer. Numbers need the country code.</p>
            <div className="space-y-2">
              <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name (e.g. Purchase Manager)" className="w-full rounded-lg border border-ink-300/60 px-3 py-2 text-sm" />
              <div className="flex gap-2">
                <input
                  value={newPhone}
                  onChange={(e) => setNewPhone(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addRecipient()}
                  placeholder="+92 300 1234567"
                  className="min-w-0 flex-1 rounded-lg border border-ink-300/60 px-3 py-2 text-sm"
                />
                <button onClick={addRecipient} className="flex items-center gap-1 rounded-lg border border-ink-300/60 px-3 text-sm font-medium text-ink-700 hover:bg-surface-muted">
                  <Plus size={14} /> Add
                </button>
              </div>
              {phoneError && <p className="text-xs text-accent-rose">{phoneError}</p>}
            </div>
            {recipients.length === 0 ? (
              <p className="mt-4 text-center text-xs text-ink-500">No saved recipients yet.</p>
            ) : (
              <ul className="mt-4 divide-y divide-ink-300/40">
                {recipients.map((r) => (
                  <li key={r.id} className="flex items-center gap-2 py-2">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink-900">{r.name}</p>
                      <p className="text-xs text-ink-500">+{r.phone}</p>
                    </div>
                    <button
                      onClick={() => send(r)}
                      disabled={!message}
                      title={message ? 'Open WhatsApp with this message' : 'Generate a message first'}
                      className="flex items-center gap-1 rounded-lg bg-[#25D366] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#1ebe5a] disabled:opacity-40"
                    >
                      <Send size={13} /> Send
                    </button>
                    <button onClick={() => setRecipients((prev) => prev.filter((x) => x.id !== r.id))} title="Remove" className="rounded-lg p-1.5 text-ink-500 hover:bg-surface-muted hover:text-accent-rose">
                      <Trash2 size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Right: preview + send */}
        <div className="flex flex-col gap-6 xl:col-span-2">
          <div className="card flex flex-col p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-ink-900">2. Check the message</h2>
                <p className="text-xs text-ink-500">{builtAt ? `Built at ${builtAt}. You can edit it before sending.` : 'Generate a message to preview it here.'}</p>
              </div>
              <span className={`text-xs ${tooLong ? 'font-semibold text-accent-amber' : 'text-ink-500'}`}>{message.length.toLocaleString()} characters</span>
            </div>

            {errors.length > 0 && (
              <div className="mb-3 rounded-xl border border-accent-rose/30 bg-rose-50 px-3 py-2 text-xs text-accent-rose">
                {errors.map((e) => (
                  <p key={e} className="flex items-start gap-1.5"><AlertTriangle size={13} className="mt-0.5 shrink-0" /> {e}</p>
                ))}
              </div>
            )}

            <div className="rounded-2xl bg-[#efeae2] p-4">
              <textarea
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Your WhatsApp message will appear here."
                rows={18}
                className="thin-scroll w-full resize-y rounded-xl rounded-tr-none bg-[#d9fdd3] px-4 py-3 font-mono text-[13px] leading-relaxed text-ink-900 shadow-sm outline-none"
              />
            </div>
            {tooLong && (
              <p className="mt-2 text-xs text-accent-amber">
                Long message: if WhatsApp doesn't open with the text, untick a report or use Copy and paste it into the chat.
              </p>
            )}

            <div className="mt-4">
              <h2 className="mb-2 text-sm font-semibold text-ink-900">3. Send</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => send(null)}
                  disabled={!message}
                  className="flex items-center gap-2 rounded-xl bg-[#25D366] px-4 py-2.5 text-sm font-semibold text-white hover:bg-[#1ebe5a] disabled:opacity-40"
                >
                  <MessageCircle size={16} /> Open WhatsApp and choose a chat or group
                </button>
                <button
                  onClick={() => void copy()}
                  disabled={!message}
                  className="flex items-center gap-2 rounded-xl border border-ink-300/60 px-4 py-2.5 text-sm font-medium text-ink-700 hover:bg-surface-muted disabled:opacity-40"
                >
                  {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? 'Copied' : 'Copy text'}
                </button>
              </div>
              <label className="mt-3 flex items-center gap-2 text-xs text-ink-500">
                <input type="checkbox" checked={useDesktop} onChange={(e) => setUseDesktop(e.target.checked)} />
                Open in the WhatsApp Desktop app instead of the browser
              </label>
              <p className="mt-2 text-xs text-ink-500">
                WhatsApp opens with the message already typed. Press <b>Send</b> in WhatsApp to deliver it. Use the green Send
                beside a saved recipient to go straight to that person's chat.
              </p>
            </div>
          </div>

          <div className="card p-5">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="flex items-center gap-2 text-sm font-semibold text-ink-900">
                <History size={16} /> Recent syncs
              </h2>
              {log.length > 0 && (
                <button onClick={() => setLog([])} className="text-xs text-ink-500 hover:text-accent-rose">Clear</button>
              )}
            </div>
            {log.length === 0 ? (
              <p className="text-center text-xs text-ink-500">Nothing sent from this computer yet.</p>
            ) : (
              <ul className="divide-y divide-ink-300/40 text-sm">
                {log.slice(0, 10).map((l) => (
                  <li key={l.at} className="flex flex-wrap items-center justify-between gap-2 py-2">
                    <span className="text-ink-900">{l.to}</span>
                    <span className="text-xs text-ink-500">{l.reports.join(', ')} · {new Date(l.at).toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-[11px] text-ink-500">Logged when WhatsApp was opened; delivery depends on pressing Send there.</p>
          </div>
        </div>
      </div>
    </div>
  );
}
