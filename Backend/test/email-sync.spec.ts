import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

const sendMail = jest.fn().mockResolvedValue({ messageId: 'x' });
jest.mock('nodemailer', () => ({ createTransport: jest.fn(() => ({ sendMail, verify: jest.fn().mockResolvedValue(true) })) }));

import { renderCustomerReport, periodRange } from '../src/email/customer-report.service';
import { EmailSyncService } from '../src/email/email-sync.service';

const customers = [
  { CardCode: 'C001', CardName: 'Alpha Leather' },
  { CardCode: 'C002', CardName: 'Beta <Gloves>' },
  { CardCode: 'C003', CardName: 'No Invoices Ltd' },
];
const invoices = [
  { DocEntry: 1, DocDate: '2026-01-10', CardCode: 'C001', CardName: 'Alpha Leather', DocTotal: 1000, DocCurrency: 'PKR', Cancelled: 'tNO', PaidToDate: 400 },
  { DocEntry: 2, DocDate: '2026-02-05', CardCode: 'C002', CardName: 'Beta <Gloves>', DocTotal: 500, DocCurrency: 'PKR', Cancelled: 'tNO', PaidToDate: 500 },
  { DocEntry: 3, DocDate: '2026-02-06', CardCode: 'C002', CardName: 'Beta <Gloves>', DocTotal: 300, DocCurrency: 'PKR', Cancelled: 'tYES', PaidToDate: 0 },
];
const opts = { from: '2026-01-01', to: '2026-12-19', label: 'Year to date', truncated: false, generatedAt: new Date('2026-12-19T06:50:00Z'), timeZone: 'Asia/Karachi' };

describe('Customer dashboard email', () => {
  it('computes the same totals as the Customer tab', () => {
    const r = renderCustomerReport(customers, invoices, opts);
    expect(r.summary).toEqual({ customers: 3, invoices: 2, invoiced: 1500, pending: 600, currency: 'PKR' });
    expect(r.subject).toContain('Customer Dashboard');
    expect(r.html).toContain('Amount Due');
    expect(r.html).toContain('Sales Analytics');
    expect(r.html).toContain('Invoice Analytics');
    expect(r.html).toContain('Customer List');
    // Only customers with an amount due are listed, and names are escaped.
    expect(r.html).toContain('Alpha Leather');
    expect(r.html).not.toContain('Beta <Gloves>');
  });

  it('attaches every customer in the CSV', () => {
    const r = renderCustomerReport(customers, invoices, opts);
    const lines = r.csv.replace('\uFEFF', '').split('\r\n');
    expect(lines).toHaveLength(4);
    expect(lines[1]).toBe('C001,Alpha Leather,1,1000,600,2026-01-10');
  });

  it('works out year-to-date in Pakistan time', () => {
    expect(periodRange('ytd', 'Asia/Karachi', new Date('2026-12-31T20:00:00Z'))).toMatchObject({ from: '2027-01-01', to: '2027-01-01' });
    expect(periodRange('mtd', 'Asia/Karachi', new Date('2026-12-19T06:00:00Z'))).toMatchObject({ from: '2026-12-01', to: '2026-12-19' });
  });
});

describe('EmailSyncService schedule', () => {
  function make(env: Record<string, string>) {
    const dir = mkdtempSync(path.join(tmpdir(), 'email-sync-'));
    const config: any = { get: (k: string) => ({ EMAIL_DATA_DIR: dir, EMAIL_DEFAULT_RECIPIENTS: 'erpmanager@example.com', ...env })[k] };
    const report: any = { build: jest.fn().mockResolvedValue({ subject: 'S', html: '<p>x</p>', csv: 'a', from: 'f', to: 't', summary: { customers: 1, invoices: 1, invoiced: 1, pending: 0, currency: 'PKR' } }) };
    return { svc: new EmailSyncService(config, report), report };
  }

  beforeEach(() => { sendMail.mockClear(); jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] }); });
  afterEach(() => jest.useRealTimers());

  it('uses EMAIL_DEFAULT_RECIPIENTS at 11:50 daily', async () => {
    jest.setSystemTime(new Date('2026-12-19T05:00:00Z')); // 10:00 PKT
    const { svc } = make({ SMTP_HOST: 'mail.example.com' });
    await svc.onModuleInit();
    expect(svc.getSettings()).toMatchObject({ enabled: true, time: '11:50', recipients: ['erpmanager@example.com'], timeZone: 'Asia/Karachi' });
    expect(svc.status().nextRun).toBe('2026-12-19 11:50');
    svc.onModuleDestroy();
  });

  it('sends once at 11:50 Pakistan time and not again that day', async () => {
    jest.setSystemTime(new Date('2026-12-19T06:49:00Z')); // 11:49 PKT
    const { svc } = make({ SMTP_HOST: 'mail.example.com', SMTP_USER: 'reports@example.com' });
    await svc.onModuleInit();
    await (svc as any).tick();
    expect(sendMail).not.toHaveBeenCalled();

    jest.setSystemTime(new Date('2026-12-19T06:50:05Z')); // 11:50 PKT
    await (svc as any).tick();
    expect(sendMail).toHaveBeenCalledTimes(1);
    const mail = sendMail.mock.calls[0][0];
    expect(mail.to).toBe('erpmanager@example.com');
    expect(mail.attachments.map((a: any) => a.filename)).toEqual(['Customer-Dashboard-t.html', 'Customer-List-t.csv']);

    jest.setSystemTime(new Date('2026-12-19T06:55:00Z'));
    await (svc as any).tick();
    expect(sendMail).toHaveBeenCalledTimes(1);
    expect(svc.status().nextRun).toBe('2026-12-20 11:50');
    svc.onModuleDestroy();
  });

  it('does nothing until SMTP is set up', async () => {
    jest.setSystemTime(new Date('2026-12-19T06:50:05Z'));
    const { svc } = make({});
    await svc.onModuleInit();
    await (svc as any).tick();
    expect(sendMail).not.toHaveBeenCalled();
    await expect(svc.sendNow()).rejects.toThrow(/SMTP_HOST/);
    svc.onModuleDestroy();
  });

  it('rejects bad addresses and times', async () => {
    const { svc } = make({ SMTP_HOST: 'h' });
    await svc.onModuleInit();
    await expect(svc.updateSettings({ recipients: ['not-an-email'] })).rejects.toThrow(/valid email/);
    await expect(svc.updateSettings({ time: '25:00' })).rejects.toThrow(/HH:MM/);
    const s = await svc.updateSettings({ recipients: ['ERPManager@example.com', 'ceo@example.com'], time: '09:30' });
    expect(s.recipients).toEqual(['erpmanager@example.com', 'ceo@example.com']);
    svc.onModuleDestroy();
  });
});
