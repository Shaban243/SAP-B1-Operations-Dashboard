import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  Eye,
  History,
  Loader2,
  Mail,
  Plug,
  Plus,
  RefreshCw,
  Save,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import Topbar from '../components/Topbar';
import { useSampleData } from '../lib/appMode';
import { backendApi, type EmailReportPeriod, type EmailSettings, type EmailStatus } from '../lib/api';

/**
 * Email Sync
 *
 * Emails the complete Customer tab dashboard (KPI cards, Sales Analytics, Invoice Analytics and the
 * Customer List, plus a CSV of every customer) from the backend. The backend sends it automatically
 * every scheduled day at the set time (default 11:50 Pakistan time to EMAIL_DEFAULT_RECIPIENTS),
 * and "Send now" sends it straight away. The backend must be running at the scheduled time.
 */

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const PERIODS: { value: EmailReportPeriod; label: string }[] = [
  { value: 'ytd', label: 'Year to date (same as Customer tab)' },
  { value: 'mtd', label: 'Month to date' },
  { value: 'last30', label: 'Last 30 days' },
  { value: 'today', label: 'Today only' },
];
const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;

function describeError(err: any): string {
  const raw = err?.response?.data?.message ?? err?.message ?? 'Request failed';
  const msg = Array.isArray(raw) ? raw.join(', ') : String(raw);
  if (!err?.response) return `${msg}. Cannot reach the backend; check that it is running.`;
  if (err.response.status === 404) return 'The backend does not have Email Sync yet. Check that the backend is up to date and restart it.';
  return msg;
}

function to12h(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h)) return hhmm;
  const suffix = h >= 12 ? 'PM' : 'AM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${suffix}`;
}

function fmtWhen(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', hour12: true });
}

function fmtNextRun(v: string | null): string {
  if (!v) return 'Not scheduled';
  const [date, time] = v.split(' ');
  const d = new Date(`${date}T00:00:00`);
  const day = Number.isNaN(d.getTime()) ? date : d.toLocaleDateString('en-GB', { weekday: 'short', day: '2-digit', month: 'short' });
  return `${day}, ${to12h(time)}`;
}

export default function EmailSyncPage() {
  const sample = useSampleData();
  const [status, setStatus] = useState<EmailStatus | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [draft, setDraft] = useState<EmailSettings | null>(null);
  const [dirty, setDirty] = useState(false);
  const [newEmail, setNewEmail] = useState('');
  const [busy, setBusy] = useState<'save' | 'send' | 'verify' | 'preview' | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);

  const load = useCallback(
    (resetDraft = false) =>
      backendApi
        .emailStatus()
        .then((s) => {
          setStatus(s);
          setLoadError(null);
          if (resetDraft) {
            setDraft(s.settings);
            setDirty(false);
          }
        })
        .catch((err) => setLoadError(describeError(err))),
    [],
  );

  useEffect(() => {
    void load(true);
    const t = window.setInterval(() => void load(false), 30000);
    return () => window.clearInterval(t);
  }, [load]);

  const update = (patch: Partial<EmailSettings>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setDirty(true);
  };

  const addEmail = () => {
    if (!draft) return;
    const parts = newEmail.split(/[,;\s]+/).map((p) => p.trim().toLowerCase()).filter(Boolean);
    const bad = parts.find((p) => !EMAIL_RE.test(p));
    if (bad) {
      setNotice({ kind: 'error', text: `"${bad}" is not a valid email address.` });
      return;
    }
    const merged = [...draft.recipients];
    for (const p of parts) if (!merged.includes(p)) merged.push(p);
    update({ recipients: merged });
    setNewEmail('');
    setNotice(null);
  };

  const save = async () => {
    if (!draft) return;
    setBusy('save');
    setNotice(null);
    try {
      await backendApi.emailSaveSettings(draft);
      await load(true);
      setNotice({ kind: 'ok', text: draft.enabled ? `Schedule saved. The Customer dashboard will be emailed at ${to12h(draft.time)}.` : 'Saved. Automatic emails are off.' });
    } catch (err) {
      setNotice({ kind: 'error', text: describeError(err) });
    } finally {
      setBusy(null);
    }
  };

  const sendNow = async () => {
    if (!draft) return;
    if (dirty) await save();
    setBusy('send');
    setNotice(null);
    try {
      const r = await backendApi.emailSendNow();
      setNotice({ kind: 'ok', text: sample ? `Sample data: "${r.subject}" was prepared for ${r.to.join(', ')}. No email was sent.` : `Sent "${r.subject}" to ${r.to.join(', ')}.` });
    } catch (err) {
      setNotice({ kind: 'error', text: describeError(err) });
    } finally {
      setBusy(null);
      void load(false);
    }
  };

  const verify = async () => {
    setBusy('verify');
    setNotice(null);
    try {
      const r = await backendApi.emailVerify();
      setNotice({ kind: r.ok ? 'ok' : 'error', text: r.message });
    } catch (err) {
      setNotice({ kind: 'error', text: describeError(err) });
    } finally {
      setBusy(null);
    }
  };

  const showPreview = async () => {
    if (dirty) await save();
    setBusy('preview');
    setNotice(null);
    try {
      setPreview(await backendApi.emailPreview());
    } catch (err) {
      setNotice({ kind: 'error', text: describeError(err) });
    } finally {
      setBusy(null);
    }
  };

  const smtpReady = Boolean(status?.smtpConfigured);

  return (
    <div>
      <Topbar title="Email Sync" subtitle="Email the complete Customer dashboard automatically every day, or send it now" />

      <div className="space-y-6 p-6">
        {loadError && (
          <p className="flex items-start gap-2 rounded-xl border border-accent-rose/30 bg-rose-50 p-4 text-sm text-accent-rose">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            {loadError}
          </p>
        )}

        {status && !smtpReady && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            <p className="flex items-center gap-2 font-semibold">
              <AlertTriangle size={16} /> Email account not set up yet
            </p>
            <p className="mt-1">
              The schedule is saved, but nothing can be sent until the backend knows which mailbox to send from. Add these lines to the
              backend <code>.env</code> and restart the backend:
            </p>
            <pre className="mt-2 overflow-x-auto rounded-lg bg-white/70 p-3 text-xs text-ink-700">{`SMTP_HOST=mail.example.com
SMTP_PORT=465
SMTP_USER=reports@example.com
SMTP_PASS=the mailbox password`}</pre>
            <p className="mt-2 text-xs">Use your own mail server, sender address and password. Microsoft 365 uses smtp.office365.com and port 587.</p>
          </div>
        )}

        {notice && (
          <p
            className={`flex items-start gap-2 rounded-xl border p-3 text-sm ${
              notice.kind === 'ok' ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-accent-rose/30 bg-rose-50 text-accent-rose'
            }`}
          >
            {notice.kind === 'ok' ? <Check size={16} className="mt-0.5 shrink-0" /> : <AlertTriangle size={16} className="mt-0.5 shrink-0" />}
            <span className="flex-1">{notice.text}</span>
            <button onClick={() => setNotice(null)} className="opacity-60 hover:opacity-100">
              <X size={14} />
            </button>
          </p>
        )}

        {/* Status row */}
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="card flex items-center gap-4 p-5">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-sky-50 text-sky-600">
              <CalendarClock size={22} />
            </div>
            <div>
              <p className="text-sm font-semibold text-ink-900">Next email</p>
              <p className="text-lg font-semibold text-ink-700">
                {status ? (status.settings.enabled ? fmtNextRun(status.nextRun) : 'Schedule off') : '…'}
              </p>
              <p className="text-xs text-ink-500">{status?.sentToday ? (sample ? 'Today’s email was prepared (not sent)' : 'Today’s email has been sent') : `Time zone ${status?.settings.timeZone ?? '…'}`}</p>
            </div>
          </div>
          <div className="card flex items-center gap-4 p-5">
            <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <Users size={22} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink-900">Recipients</p>
              <p className="text-lg font-semibold text-ink-700">{status?.settings.recipients.length ?? '…'}</p>
              <p className="truncate text-xs text-ink-500">{status?.settings.recipients.join(', ') || '—'}</p>
            </div>
          </div>
          <div className="card flex items-center gap-4 p-5">
            <div className={`flex h-12 w-12 items-center justify-center rounded-xl ${smtpReady ? 'bg-emerald-50 text-accent-green' : 'bg-amber-50 text-accent-amber'}`}>
              <Mail size={22} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink-900">Sending mailbox</p>
              <p className="truncate text-lg font-semibold text-ink-700">{status ? status.sender || (smtpReady ? status.smtpHost : 'Not set') : '…'}</p>
              <p className="truncate text-xs text-ink-500">{smtpReady ? `via ${status?.smtpHost}` : 'Add SMTP settings to the backend .env'}</p>
            </div>
          </div>
        </div>

        {draft && (
          <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
            {/* Schedule */}
            <div className="card p-5">
              <div className="mb-4 flex items-center justify-between border-b border-ink-300/30 pb-3">
                <p className="flex items-center gap-2 text-base font-semibold text-ink-900">
                  <CalendarClock size={18} className="text-sky-600" /> Schedule
                </p>
                <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-ink-700">
                  <span>{draft.enabled ? 'On' : 'Off'}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.enabled}
                    onClick={() => update({ enabled: !draft.enabled })}
                    className={`relative h-6 w-11 rounded-full transition-colors ${draft.enabled ? 'bg-sky-600' : 'bg-ink-300'}`}
                  >
                    <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${draft.enabled ? 'left-[22px]' : 'left-0.5'}`} />
                  </button>
                </label>
              </div>

              <div className="space-y-4">
                <div>
                  <p className="mb-1 text-xs font-medium text-ink-500">Send at (Pakistan time)</p>
                  <div className="flex items-center gap-3">
                    <input
                      type="time"
                      value={draft.time}
                      onChange={(e) => update({ time: e.target.value })}
                      className="rounded-lg border border-ink-300/50 bg-surface px-3 py-2 text-sm text-ink-900 outline-none focus:border-sky-500"
                    />
                    <span className="text-sm text-ink-500">{to12h(draft.time)} every selected day</span>
                  </div>
                </div>

                <div>
                  <p className="mb-1 text-xs font-medium text-ink-500">Days</p>
                  <div className="flex flex-wrap gap-2">
                    {DAYS.map((label, i) => {
                      const on = draft.days.includes(i);
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => update({ days: on ? draft.days.filter((d) => d !== i) : [...draft.days, i].sort() })}
                          className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                            on ? 'bg-sky-600 text-white' : 'border border-ink-300/50 bg-surface text-ink-500 hover:text-ink-900'
                          }`}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <p className="mb-1 text-xs font-medium text-ink-500">Report period</p>
                  <select
                    value={draft.period}
                    onChange={(e) => update({ period: e.target.value as EmailReportPeriod })}
                    className="w-full rounded-lg border border-ink-300/50 bg-surface px-3 py-2 text-sm text-ink-900 outline-none focus:border-sky-500"
                  >
                    {PERIODS.map((p) => (
                      <option key={p.value} value={p.value}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="rounded-lg bg-surface-muted p-3 text-xs text-ink-500">
                  The email holds the complete Customer dashboard: Amount Due, Customers, Invoices and Amount Invoiced cards, Sales
                  Analytics by month, Invoice Analytics and the Customer List, with the full customer list attached for Excel. It is
                  sent by the backend, so keep the backend running on this PC at the scheduled time. If the PC was off, it goes
                  out when the backend starts again, up to 90 minutes late.
                </div>
              </div>
            </div>

            {/* Recipients */}
            <div className="card p-5">
              <div className="mb-4 flex items-center justify-between border-b border-ink-300/30 pb-3">
                <p className="flex items-center gap-2 text-base font-semibold text-ink-900">
                  <Users size={18} className="text-brand-600" /> Recipients
                </p>
                <span className="text-xs text-ink-500">{draft.recipients.length} address{draft.recipients.length === 1 ? '' : 'es'}</span>
              </div>

              <div className="mb-3 flex gap-2">
                <input
                  value={newEmail}
                  onChange={(e) => setNewEmail(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && addEmail()}
                  placeholder="name@example.com"
                  className="flex-1 rounded-lg border border-ink-300/50 bg-surface px-3 py-2 text-sm outline-none placeholder:text-ink-500 focus:border-sky-500"
                />
                <button
                  onClick={addEmail}
                  disabled={!newEmail.trim()}
                  className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-2 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-50"
                >
                  <Plus size={15} /> Add
                </button>
              </div>

              <ul className="space-y-2">
                {draft.recipients.map((r) => (
                  <li key={r} className="flex items-center gap-3 rounded-lg border border-ink-300/40 px-3 py-2">
                    <span className="flex h-8 w-8 items-center justify-center rounded-full bg-sky-50 text-xs font-semibold uppercase text-sky-700">
                      {r.slice(0, 2)}
                    </span>
                    <span className="flex-1 truncate text-sm text-ink-900">{r}</span>
                    <button
                      onClick={() => update({ recipients: draft.recipients.filter((x) => x !== r) })}
                      title="Remove"
                      className="rounded-md p-1 text-ink-500 hover:bg-rose-50 hover:text-accent-rose"
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
                {draft.recipients.length === 0 && <li className="p-4 text-center text-sm text-ink-500">No recipients yet.</li>}
              </ul>
            </div>
          </div>
        )}

        {/* Actions */}
        {draft && (
          <div className="card flex flex-wrap items-center gap-3 p-4">
            <button
              onClick={save}
              disabled={busy !== null || !dirty}
              className="flex items-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-sky-500 disabled:opacity-50"
            >
              {busy === 'save' ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />}
              Save schedule
            </button>
            <button
              onClick={sendNow}
              disabled={busy !== null || !draft.recipients.length}
              className="flex items-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-500 disabled:opacity-50"
            >
              {busy === 'send' ? <Loader2 size={16} className="animate-spin" /> : <Send size={16} />}
              Send now
            </button>
            <button
              onClick={showPreview}
              disabled={busy !== null}
              className="flex items-center gap-2 rounded-xl border border-ink-300/50 bg-surface px-4 py-2.5 text-sm font-semibold text-ink-700 hover:text-ink-900 disabled:opacity-50"
            >
              {busy === 'preview' ? <Loader2 size={16} className="animate-spin" /> : <Eye size={16} />}
              Preview email
            </button>
            <button
              onClick={verify}
              disabled={busy !== null || !smtpReady}
              className="flex items-center gap-2 rounded-xl border border-ink-300/50 bg-surface px-4 py-2.5 text-sm font-semibold text-ink-700 hover:text-ink-900 disabled:opacity-50"
            >
              {busy === 'verify' ? <Loader2 size={16} className="animate-spin" /> : <Plug size={16} />}
              Test mail server
            </button>
            {dirty && <span className="text-xs font-medium text-accent-amber">Unsaved changes</span>}
            <button onClick={() => void load(true)} title="Reload" className="ml-auto rounded-lg border border-ink-300/50 p-2 text-ink-500 hover:text-ink-900">
              <RefreshCw size={14} />
            </button>
          </div>
        )}

        {/* Preview */}
        {preview && (
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between border-b border-ink-300/30 px-5 py-3">
              <p className="truncate text-sm font-semibold text-ink-900">Preview: {preview.subject}</p>
              <button onClick={() => setPreview(null)} className="rounded-md p-1 text-ink-500 hover:text-ink-900">
                <X size={16} />
              </button>
            </div>
            <iframe title="Email preview" srcDoc={preview.html} sandbox="" className="h-[800px] w-full bg-slate-100" />
          </div>
        )}

        {/* History */}
        <div className="card p-5">
          <p className="mb-3 flex items-center gap-2 text-base font-semibold text-ink-900">
            <History size={18} className="text-ink-500" /> Sent history
          </p>
          {status?.log.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-ink-300/40 text-left text-xs uppercase text-ink-500">
                    <th className="py-2 pr-3">When</th>
                    <th className="py-2 pr-3">How</th>
                    <th className="py-2 pr-3">To</th>
                    <th className="py-2">Result</th>
                  </tr>
                </thead>
                <tbody>
                  {status.log.map((e, i) => (
                    <tr key={`${e.at}-${i}`} className="border-b border-ink-300/20 align-top">
                      <td className="whitespace-nowrap py-2 pr-3 text-ink-700">{fmtWhen(e.at)}</td>
                      <td className="py-2 pr-3 text-ink-500">{e.trigger === 'schedule' ? 'Scheduled' : 'Send now'}</td>
                      <td className="py-2 pr-3 text-ink-700">{e.to.join(', ')}</td>
                      <td className="py-2">
                        {e.ok ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">
                            <Check size={12} /> Sent
                          </span>
                        ) : (
                          <span className="text-xs text-accent-rose">{e.error ?? 'Failed'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-ink-500">Nothing sent yet.</p>
          )}
        </div>
      </div>
    </div>
  );
}
