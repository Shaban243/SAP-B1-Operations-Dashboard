import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Bot, Check, Copy, Loader2, RotateCcw, SendHorizontal, Sparkles, User } from 'lucide-react';
import Topbar from '../components/Topbar';
import Markdown from '../components/Markdown';
import { backendApi, type AiHistoryMessage } from '../lib/api';
import { useSampleData } from '../lib/appMode';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  toolsUsed?: string[];
  error?: boolean;
  at: string;
}

const STORAGE_KEY = 'opsdashboard.assistant.chat';
const MAX_HISTORY = 16;

const SUGGESTIONS = [
  'Show open sales orders from this month',
  'Find purchase order 1024',
  'Which purchase orders are overdue?',
  'List overdue GRPOs not yet invoiced',
  'Top 10 customers by invoiced amount this year',
  'Which items are below minimum stock?',
  'How much do we owe our top vendors?',
  'What does the Overdue GRPO card mean?',
];

const TOOL_LABELS: Record<string, string> = {
  search_documents: 'Searched SAP documents',
  get_document: 'Opened document',
  find_business_partners: 'Looked up partners',
  find_items: 'Looked up items',
  get_customer_sales_summary: 'Sales summary',
  get_vendor_balances: 'Vendor balances',
  get_open_grpos: 'Open GRPOs',
  get_low_stock_items: 'Low stock',
};

function describeError(err: any): string {
  const status: number | undefined = err?.response?.status;
  const raw = err?.response?.data?.message ?? err?.message ?? 'The assistant could not answer';
  const msg = Array.isArray(raw) ? raw.join(', ') : String(raw);
  if (!err?.response) {
    if (err?.code === 'ECONNABORTED') return 'The assistant took too long to answer (local AI models can be slow on the first question while they load). Try again, or try a narrower question (a document number, a customer or a shorter date range).';
    return `${msg}. Cannot reach the backend. Check that it is running and that VITE_API_BASE_URL is correct.`;
  }
  if (status === 404) return 'The backend has no /api/ai/chat route. Check that the backend is up to date and restart it.';
  if (status === 401) return 'VITE_DEV_BEARER_TOKEN does not match DEV_BEARER_TOKEN in the backend .env.';
  return `${msg}${status ? ` (${status})` : ''}`;
}

function loadChat(): ChatMessage[] {
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ChatMessage[]) : [];
  } catch {
    return [];
  }
}

const newId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function AssistantPage() {
  const sample = useSampleData();
  const [messages, setMessages] = useState<ChatMessage[]>(loadChat);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(messages.slice(-60)));
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, busy]);

  useEffect(() => { inputRef.current?.focus(); }, []);

  async function send(text: string) {
    const question = text.trim();
    if (!question || busy) return;
    const history: AiHistoryMessage[] = messages
      .filter((m) => !m.error)
      .slice(-MAX_HISTORY)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 12000) }));
    setMessages((prev) => [...prev, { id: newId(), role: 'user', content: question, at: new Date().toISOString() }]);
    setDraft('');
    setBusy(true);
    try {
      const res = await backendApi.aiChat(question, history);
      setMessages((prev) => [...prev, {
        id: newId(), role: 'assistant', content: res.answer || res.reply || '(no answer)', toolsUsed: res.toolsUsed, at: new Date().toISOString(),
      }]);
    } catch (err) {
      setMessages((prev) => [...prev, { id: newId(), role: 'assistant', content: describeError(err), error: true, at: new Date().toISOString() }]);
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send(draft);
    }
  }

  async function copy(m: ChatMessage) {
    try {
      await navigator.clipboard.writeText(m.content);
      setCopied(m.id);
      setTimeout(() => setCopied(null), 1500);
    } catch { /* clipboard blocked */ }
  }

  return (
    <div className="flex h-full flex-col">
      <Topbar title="AI Assistant" subtitle="Ask about sales orders, purchase orders, invoices, GRPOs, customers, vendors and stock" />

      <div className="thin-scroll flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto flex max-w-4xl flex-col gap-5">
          {messages.length === 0 && (
            <div className="rounded-2xl border border-ink-300/40 bg-surface p-8 text-center shadow-card">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-brand-500 to-accent-purple text-white">
                <Sparkles size={26} />
              </div>
              <h2 className="text-lg font-semibold text-ink-900">How can I help you today?</h2>
              <p className="mx-auto mt-1 max-w-xl text-sm text-ink-500">
                I search SAP Business One for you: find any sales order, purchase order, delivery, invoice or GRPO by number,
                customer, vendor, date or status, open its lines, check stock, and explain the numbers on this dashboard.
              </p>
              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                {SUGGESTIONS.map((s) => (
                  <button
                    key={s}
                    onClick={() => void send(s)}
                    className="rounded-xl border border-ink-300/50 px-4 py-3 text-left text-sm text-ink-700 transition-colors hover:border-brand-400 hover:bg-brand-50 hover:text-brand-700"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div key={m.id} className={`flex gap-3 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                  m.role === 'user' ? 'bg-brand-100 text-brand-700' : 'bg-gradient-to-br from-brand-500 to-accent-purple text-white'
                }`}
              >
                {m.role === 'user' ? <User size={16} /> : <Bot size={16} />}
              </div>
              <div className={`group min-w-0 max-w-[85%] ${m.role === 'user' ? 'items-end text-right' : ''}`}>
                <div
                  className={`inline-block max-w-full rounded-2xl px-4 py-3 text-left ${
                    m.role === 'user'
                      ? 'bg-brand-600 text-sm text-white'
                      : m.error
                        ? 'border border-accent-rose/30 bg-rose-50 text-sm text-accent-rose'
                        : 'border border-ink-300/40 bg-surface shadow-card'
                  }`}
                >
                  {m.role === 'assistant' && !m.error ? <Markdown text={m.content} /> : <p className="whitespace-pre-wrap">{m.content}</p>}
                </div>
                <div className={`mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-500 ${m.role === 'user' ? 'justify-end' : ''}`}>
                  <span>{timeOf(m.at)}</span>
                  {m.toolsUsed?.map((t) => (
                    <span key={t} className="rounded-full bg-surface-muted px-2 py-0.5">{TOOL_LABELS[t] ?? t}</span>
                  ))}
                  {m.role === 'assistant' && !m.error && (
                    <button onClick={() => void copy(m)} className="flex items-center gap-1 opacity-0 transition-opacity hover:text-ink-900 group-hover:opacity-100">
                      {copied === m.id ? <Check size={12} /> : <Copy size={12} />}
                      {copied === m.id ? 'Copied' : 'Copy'}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}

          {busy && (
            <div className="flex gap-3">
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-brand-500 to-accent-purple text-white">
                <Bot size={16} />
              </div>
              <div className="flex items-center gap-2 rounded-2xl border border-ink-300/40 bg-surface px-4 py-3 text-sm text-ink-500 shadow-card">
                <Loader2 size={16} className="animate-spin text-brand-600" />
                Searching…
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      <div className="border-t border-ink-300/40 bg-surface px-6 py-4">
        <div className="mx-auto flex max-w-4xl items-end gap-3">
          {messages.length > 0 && (
            <button
              onClick={() => setMessages([])}
              disabled={busy}
              title="Start a new chat"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-ink-300/50 text-ink-500 hover:bg-surface-muted hover:text-ink-900 disabled:opacity-50"
            >
              <RotateCcw size={18} />
            </button>
          )}
          <div className="flex flex-1 items-end rounded-xl border border-ink-300/60 bg-surface-muted px-3 py-2 focus-within:border-brand-400 focus-within:bg-surface">
            <textarea
              ref={inputRef}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onKeyDown}
              rows={1}
              maxLength={4000}
              placeholder="Ask e.g. “Show sales order 5021” or “Purchase orders for vendor V0002”"
              className="thin-scroll max-h-40 min-h-[28px] flex-1 resize-none bg-transparent py-1 text-sm text-ink-900 outline-none placeholder:text-ink-500"
              style={{ height: 'auto' }}
              onInput={(e) => {
                const el = e.currentTarget;
                el.style.height = 'auto';
                el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
              }}
            />
          </div>
          <button
            onClick={() => void send(draft)}
            disabled={busy || !draft.trim()}
            className="flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-medium text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? <Loader2 size={16} className="animate-spin" /> : <SendHorizontal size={16} />}
            Send
          </button>
        </div>
        <p className="mx-auto mt-2 max-w-4xl text-[11px] text-ink-500">
          {sample
            ? 'A built-in keyword assistant answers from sample data. The full version uses an AI model (Ollama or OpenAI) with the same read-only tools.'
            : 'Read-only. Answers come from live SAP data through the backend; check important figures in SAP before acting on them.'}
        </p>
      </div>
    </div>
  );
}
