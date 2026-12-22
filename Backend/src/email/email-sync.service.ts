import { BadRequestException, Injectable, Logger, OnModuleDestroy, OnModuleInit, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { promises as fs } from 'node:fs';
import * as path from 'node:path';
import * as nodemailer from 'nodemailer';
import { usesSampleData } from '../sap/sample/sample-mode';
import { CustomerReportService, ReportPeriod, todayIn } from './customer-report.service';

/**
 * Email Sync: emails the Customer dashboard to a list of addresses, on demand ("Send now") and
 * automatically every day at a set time (default 11:50 Pakistan time).
 *
 * The schedule runs inside this backend, so the backend must be running at that time.
 * If the PC was off or the backend stopped at the set time, the email still goes out when the
 * backend comes back, as long as that is within CATCH_UP_MINUTES of the set time on the same day.
 *
 * Settings and the send log are kept in data/email-sync.json next to the backend (no database).
 */

export interface EmailSettings {
  enabled: boolean;
  /** "HH:MM", 24-hour, in timeZone. */
  time: string;
  /** 0 = Sunday ... 6 = Saturday. */
  days: number[];
  recipients: string[];
  period: ReportPeriod;
  timeZone: string;
}

export interface EmailLogEntry {
  at: string;
  trigger: 'schedule' | 'manual';
  to: string[];
  ok: boolean;
  subject?: string;
  error?: string;
}

interface StoreFile {
  settings: EmailSettings;
  lastScheduledDate?: string;
  log: EmailLogEntry[];
}

const CATCH_UP_MINUTES = 90;
const RETRY_MINUTES = 5;
const TICK_MS = 20_000;
const EMAIL_RE = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

@Injectable()
export class EmailSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly log = new Logger(EmailSyncService.name);
  private timer?: NodeJS.Timeout;
  private store!: StoreFile;
  private sending = false;
  private lastFailureAt = 0;
  private readonly file: string;

  constructor(private readonly config: ConfigService, private readonly report: CustomerReportService) {
    const dir = this.config.get<string>('EMAIL_DATA_DIR') || path.join(process.cwd(), 'data');
    this.file = path.join(dir, 'email-sync.json');
  }

  /* ---------------------------- lifecycle ---------------------------- */

  async onModuleInit() {
    this.store = await this.load();
    this.timer = setInterval(() => void this.tick(), TICK_MS);
    this.timer.unref?.();
    const s = this.store.settings;
    this.log.log(
      `Email Sync ${s.enabled ? `scheduled daily at ${s.time} (${s.timeZone}) to ${s.recipients.join(', ') || 'nobody'}` : 'schedule is off'}` +
        `${this.smtpConfigured ? '' : ' — SMTP is not set in .env yet, so nothing can be sent.'}`,
    );
    void this.tick();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /* ----------------------------- settings ---------------------------- */

  private defaults(): EmailSettings {
    const recipients = (this.config.get<string>('EMAIL_DEFAULT_RECIPIENTS') || '')
      .split(/[,;\s]+/).map((s) => s.trim()).filter(Boolean);
    return {
      enabled: true,
      time: this.config.get<string>('EMAIL_DEFAULT_TIME') || '11:50',
      days: [0, 1, 2, 3, 4, 5, 6],
      recipients,
      period: 'ytd',
      timeZone: this.config.get<string>('EMAIL_TIMEZONE') || 'Asia/Karachi',
    };
  }

  private async load(): Promise<StoreFile> {
    try {
      const parsed = JSON.parse(await fs.readFile(this.file, 'utf8')) as Partial<StoreFile>;
      return { settings: { ...this.defaults(), ...(parsed.settings ?? {}) }, lastScheduledDate: parsed.lastScheduledDate, log: parsed.log ?? [] };
    } catch {
      const fresh: StoreFile = { settings: this.defaults(), log: [] };
      await this.save(fresh).catch((e) => this.log.warn(`Could not create ${this.file}: ${(e as Error).message}`));
      return fresh;
    }
  }

  private async save(store = this.store) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    await fs.writeFile(this.file, JSON.stringify(store, null, 2), 'utf8');
  }

  getSettings(): EmailSettings {
    return this.store.settings;
  }

  async updateSettings(input: Partial<EmailSettings>): Promise<EmailSettings> {
    const next: EmailSettings = { ...this.store.settings };
    if (input.enabled !== undefined) next.enabled = Boolean(input.enabled);
    if (input.time !== undefined) {
      if (!TIME_RE.test(input.time)) throw new BadRequestException('Time must be HH:MM in 24-hour format, e.g. 11:50.');
      next.time = input.time;
    }
    if (input.days !== undefined) {
      const days = [...new Set(input.days.map(Number))].filter((d) => Number.isInteger(d) && d >= 0 && d <= 6).sort();
      if (!days.length) throw new BadRequestException('Pick at least one day.');
      next.days = days;
    }
    if (input.recipients !== undefined) next.recipients = this.cleanRecipients(input.recipients);
    if (input.period !== undefined) {
      if (!['ytd', 'mtd', 'last30', 'today'].includes(input.period)) throw new BadRequestException('Unknown period.');
      next.period = input.period;
    }
    if (input.timeZone !== undefined) {
      try { new Intl.DateTimeFormat('en-US', { timeZone: input.timeZone }); } catch { throw new BadRequestException('Unknown time zone.'); }
      next.timeZone = input.timeZone;
    }
    if (next.enabled && !next.recipients.length) throw new BadRequestException('Add at least one email address before turning the schedule on.');
    // A changed time should fire today if it is still ahead, so forget "already sent today" only when the time moved later.
    if (next.time !== this.store.settings.time && next.time > this.nowParts(next.timeZone).hhmm) this.store.lastScheduledDate = undefined;
    this.store.settings = next;
    await this.save();
    return next;
  }

  private cleanRecipients(list: string[]): string[] {
    const out: string[] = [];
    for (const raw of list) {
      const e = String(raw).trim().toLowerCase();
      if (!e) continue;
      if (!EMAIL_RE.test(e)) throw new BadRequestException(`"${raw}" is not a valid email address.`);
      if (!out.includes(e)) out.push(e);
    }
    if (out.length > 50) throw new BadRequestException('At most 50 recipients.');
    return out;
  }

  /* ------------------------------ status ----------------------------- */

  /** With sample data the whole flow runs, but no email leaves the computer. */
  private get sample(): boolean {
    return usesSampleData(this.config);
  }

  get smtpConfigured(): boolean {
    return this.sample || Boolean(this.config.get<string>('SMTP_HOST'));
  }

  status() {
    const s = this.store.settings;
    return {
      smtpConfigured: this.smtpConfigured,
      smtpHost: this.sample ? 'sample data (no email is sent)' : this.config.get<string>('SMTP_HOST') || null,
      sender: this.sender() || null,
      settings: s,
      nextRun: s.enabled ? this.nextRun() : null,
      sentToday: this.store.lastScheduledDate === this.nowParts(s.timeZone).date,
      sending: this.sending,
      serverTime: this.nowParts(s.timeZone),
      log: this.store.log.slice(0, 30),
    };
  }

  private nowParts(timeZone: string, now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short',
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
    return { date: todayIn(timeZone, now), hhmm: `${get('hour')}:${get('minute')}`, day };
  }

  /** Next scheduled run as "YYYY-MM-DD HH:MM" in the schedule's time zone. */
  private nextRun(): string | null {
    const s = this.store.settings;
    const now = new Date();
    for (let i = 0; i < 8; i++) {
      const probe = new Date(now.getTime() + i * 86_400_000);
      const p = this.nowParts(s.timeZone, probe);
      if (!s.days.includes(p.day)) continue;
      if (i === 0 && (p.hhmm > s.time || this.store.lastScheduledDate === p.date)) {
        // Today's slot is used or past (catch-up still possible if not sent).
        if (this.store.lastScheduledDate !== p.date && minutesBetween(s.time, p.hhmm) <= CATCH_UP_MINUTES) return `${p.date} ${p.hhmm}`;
        continue;
      }
      return `${p.date} ${s.time}`;
    }
    return null;
  }

  /* ------------------------------ sending ---------------------------- */

  private sender(): string {
    if (this.sample) return 'reports@example.com';
    return this.config.get<string>('MAIL_FROM') || this.config.get<string>('SMTP_USER') || '';
  }

  private transport() {
    if (this.sample) return nodemailer.createTransport({ jsonTransport: true }); // builds the message, sends nothing
    const host = this.config.get<string>('SMTP_HOST');
    if (!host) {
      throw new ServiceUnavailableException(
        'Email is not set up yet. Add SMTP_HOST, SMTP_PORT, SMTP_USER and SMTP_PASS to the backend .env and restart the backend.',
      );
    }
    const port = Number(this.config.get<number>('SMTP_PORT') ?? 587);
    const secureSetting = String(this.config.get<string>('SMTP_SECURE') ?? 'auto').toLowerCase();
    const secure = secureSetting === 'auto' ? port === 465 : secureSetting === 'true';
    const user = this.config.get<string>('SMTP_USER');
    return nodemailer.createTransport({
      host,
      port,
      secure,
      auth: user ? { user, pass: this.config.get<string>('SMTP_PASS') ?? '' } : undefined,
      tls: { rejectUnauthorized: String(this.config.get('SMTP_TLS_REJECT_UNAUTHORIZED') ?? 'true') !== 'false' },
      connectionTimeout: 20_000,
    });
  }

  async verify() {
    if (this.sample) return { ok: true, message: 'Sample data: no mail server is used and no email is sent.' };
    try {
      await this.transport().verify();
      return { ok: true, message: `Connected to ${this.config.get('SMTP_HOST')} and signed in.` };
    } catch (e) {
      if (e instanceof ServiceUnavailableException) throw e;
      return { ok: false, message: smtpHint((e as Error).message) };
    }
  }

  async preview() {
    const s = this.store.settings;
    const r = await this.report.build(s.period, s.timeZone);
    return { subject: r.subject, html: r.html, summary: r.summary };
  }

  async sendNow(recipients?: string[]) {
    const to = recipients?.length ? this.cleanRecipients(recipients) : this.store.settings.recipients;
    if (!to.length) throw new BadRequestException('Add at least one email address.');
    return this.send(to, 'manual');
  }

  private async send(to: string[], trigger: 'schedule' | 'manual') {
    if (this.sending) throw new BadRequestException('An email is already being sent; try again in a minute.');
    this.sending = true;
    const s = this.store.settings;
    const entry: EmailLogEntry = { at: new Date().toISOString(), trigger, to, ok: false };
    try {
      const transporter = this.transport();
      const report = await this.report.build(s.period, s.timeZone);
      entry.subject = report.subject;
      const from = this.sender();
      await transporter.sendMail({
        from: from ? `"${this.config.get<string>('APP_NAME') ?? 'SAP B1 Operations Dashboard'}" <${from}>` : undefined,
        to: to.join(', '),
        subject: report.subject,
        html: report.html,
        text: `Customer Dashboard ${report.from} to ${report.to}. Customers: ${report.summary.customers}, invoices: ${report.summary.invoices}, invoiced: ${report.summary.currency} ${Math.round(report.summary.invoiced).toLocaleString('en-US')}. Open the HTML version of this email or the attachments to see the full dashboard.`,
        attachments: [
          { filename: `Customer-Dashboard-${report.to}.html`, content: report.html, contentType: 'text/html; charset=utf-8' },
          { filename: `Customer-List-${report.to}.csv`, content: report.csv, contentType: 'text/csv; charset=utf-8' },
        ],
      });
      entry.ok = true;
      this.log.log(`Customer dashboard ${this.sample ? 'prepared (sample data, not sent) for' : 'emailed to'} ${to.join(', ')} (${trigger}).`);
      return { ok: true, to, subject: report.subject, at: entry.at };
    } catch (e) {
      entry.error = e instanceof ServiceUnavailableException ? (e.message) : smtpHint((e as Error).message);
      this.log.error(`Email Sync failed (${trigger}): ${entry.error}`);
      if (trigger === 'manual') throw new BadRequestException(entry.error);
      throw e;
    } finally {
      this.sending = false;
      this.store.log.unshift(entry);
      this.store.log = this.store.log.slice(0, 100);
      await this.save().catch(() => undefined);
    }
  }

  /** Runs every 20 seconds: sends once per scheduled day, at or shortly after the set time. */
  private async tick() {
    const s = this.store?.settings;
    if (!s || !s.enabled || !s.recipients.length || this.sending || !this.smtpConfigured) return;
    const now = this.nowParts(s.timeZone);
    if (!s.days.includes(now.day) || this.store.lastScheduledDate === now.date) return;
    if (now.hhmm < s.time || minutesBetween(s.time, now.hhmm) > CATCH_UP_MINUTES) return;
    if (Date.now() - this.lastFailureAt < RETRY_MINUTES * 60_000) return;
    try {
      await this.send(s.recipients, 'schedule');
      this.store.lastScheduledDate = now.date;
      await this.save();
    } catch {
      this.lastFailureAt = Date.now();
    }
  }
}

function minutesBetween(a: string, b: string): number {
  const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  return toMin(b) - toMin(a);
}

function smtpHint(message: string): string {
  const m = message || 'Unknown error';
  if (/Invalid login|535|authentication failed|EAUTH/i.test(m)) return `${m}. The mail server rejected SMTP_USER / SMTP_PASS (for Gmail or Microsoft 365 an app password may be needed).`;
  if (/ECONNREFUSED|ETIMEDOUT|ENOTFOUND|EHOSTUNREACH|Greeting never received/i.test(m)) return `${m}. Cannot reach SMTP_HOST on SMTP_PORT; check the host name, port (465 or 587) and firewall.`;
  if (/self.signed|certificate|wrong version number/i.test(m)) return `${m}. TLS problem: try SMTP_PORT=587 with SMTP_SECURE=false, or 465 with SMTP_SECURE=true.`;
  return m;
}
