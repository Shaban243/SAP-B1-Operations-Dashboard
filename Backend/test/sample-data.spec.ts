import { ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import axios from 'axios';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import * as path from 'node:path';
import { validateEnv } from '../src/config/env.validation';
import { buildSampleData } from '../src/sap/sample/sample-data';
import { queryRows } from '../src/sap/sample/sample-odata';
import { planQuestion } from '../src/ai/keyword-assistant';

const TODAY = '2026-12-22';

describe('sample data settings', () => {
  it('uses sample data when nothing is configured', () => {
    expect(validateEnv({})).toMatchObject({ USE_SAMPLE_DATA: true, AI_PROVIDER: 'keyword', SAP_BASE_URL: 'https://sample.invalid/b1s/v2' });
    expect(validateEnv({ SAP_BASE_URL: '', SAP_PASSWORD: '' })).toMatchObject({ USE_SAMPLE_DATA: true });
  });
  it('never uses real SAP or mail settings with sample data', () => {
    const env = validateEnv({ USE_SAMPLE_DATA: 'true', SAP_BASE_URL: 'https://real-sap:50000/b1s/v2', SAP_PASSWORD: 'real', SMTP_HOST: 'mail.real' });
    expect(JSON.stringify(env)).not.toMatch(/real/);
  });
  it('does not fall back to sample data when SAP is configured', () => {
    expect(() => validateEnv({ SAP_BASE_URL: 'https://sap:50000/b1s/v2' })).toThrow(/SAP_COMPANY_DB/);
    expect(() => validateEnv({ USE_SAMPLE_DATA: 'false' })).toThrow(/SAP_BASE_URL/);
  });
});

describe('sample data', () => {
  const data = buildSampleData(TODAY);
  it('is the same on every run', () => expect(buildSampleData(TODAY)).toEqual(data));
  it('has no document dated in the future', () => {
    for (const name of ['Orders', 'Invoices', 'DeliveryNotes', 'PurchaseOrders', 'PurchaseDeliveryNotes', 'PurchaseInvoices']) {
      expect(data[name].length).toBeGreaterThan(50);
      expect(data[name].every((d) => String(d.DocDate) <= TODAY)).toBe(true);
      expect(new Set(data[name].map((d) => d.DocNum)).size).toBe(data[name].length);
    }
  });
  it('vendor balances match the unpaid purchase invoices', () => {
    for (const v of data.BusinessPartners.filter((p) => p.CardType === 'cSupplier')) {
      const unpaid = data.PurchaseInvoices.filter((i) => i.CardCode === v.CardCode && i.Cancelled === 'tNO')
        .reduce((s, i) => s + Number(i.DocTotal) - Number(i.PaidToDate), 0);
      expect(Number(v.CurrentAccountBalance) + unpaid).toBe(0);
    }
  });
});

describe('sample OData queries', () => {
  const rows = [{ A: 1, D: '2026-01-05', N: "O'Neil" }, { A: 2, D: '2026-02-05', N: 'Acme' }, { A: 3, D: '2026-03-05', N: 'Acme Two' }];
  it('filters, sorts, limits and selects', () => {
    expect(queryRows(rows, { $filter: "D ge 2026-02-01 and (contains(N,'acme') or A eq 1)", $orderby: 'A desc', $top: 1, $select: 'A' })).toEqual([{ A: 3 }]);
    expect(queryRows(rows, { $filter: "N eq 'O''Neil'" })).toHaveLength(1);
  });
  it('rejects filters it does not understand', () => expect(() => queryRows(rows, { $filter: 'A foo 1' })).toThrow());
});

describe('keyword assistant', () => {
  it.each([
    ['Show open sales orders from this month', 'search_documents', { docType: 'sales_order', status: 'open', from: '2026-12-01' }],
    ['Find purchase order 1024', 'get_document', { docType: 'purchase_order', docNum: 1024 }],
    ['Which purchase orders are overdue?', 'search_documents', { docType: 'purchase_order', status: 'overdue' }],
    ['List overdue GRPOs not yet invoiced', 'get_open_grpos', { overdueOnly: true }],
    ['Top 10 customers by invoiced amount this year', 'get_customer_sales_summary', { from: '2026-01-01', top: 10 }],
    ['Which items are below minimum stock?', 'get_low_stock_items', {}],
    ['How much do we owe our top vendors?', 'get_vendor_balances', {}],
    ['Open POs for vendor V0012', 'search_documents', { docType: 'purchase_order', partner: 'V0012', status: 'open' }],
    ['invoices for customer C0003', 'search_documents', { docType: 'sales_invoice', partner: 'C0003' }],
    ['Stock of Biker Jacket', 'find_items', { query: 'biker jacket' }],
  ])('%s', (question, tool, args) => {
    const plan: any = planQuestion(question, TODAY);
    expect(plan.calls[0]).toMatchObject({ tool, args });
  });
  it('explains cards and refuses changes', () => {
    expect((planQuestion('What does the Overdue GRPO card mean?', TODAY) as any).answer).toContain('goods receipt');
    expect((planQuestion('Delete sales order 5021', TODAY) as any).answer).toContain('only read');
  });
});

describe('the whole API with sample data', () => {
  let app: INestApplication;
  let http: ReturnType<typeof axios.create>;

  beforeAll(async () => {
    process.env.EMAIL_DATA_DIR = mkdtempSync(path.join(tmpdir(), 'sample-data-'));
    process.env.USE_SAMPLE_DATA = 'true';
    const { AppModule } = await import('../src/app.module');
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).setLogger(false as any).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, transformOptions: { enableImplicitConversion: true } }));
    await app.listen(0, '127.0.0.1');
    http = axios.create({ baseURL: `${await app.getUrl()}/api`, proxy: false });
  });
  afterAll(async () => { await app?.close(); delete process.env.USE_SAMPLE_DATA; delete process.env.EMAIL_DATA_DIR; });

  const to = new Date().toISOString().slice(0, 10);
  const from = new Date(Date.now() - 365 * 86_400_000).toISOString().slice(0, 10);
  const range = `from=${from}&to=${to}&top=5000`;

  it.each([
    '/sales/customers?top=5000', `/sales/invoices?${range}`, '/vendors?top=5000', `/vendors/purchase-invoices?${range}`,
    `/purchase/orders?${range}`, '/purchase/grpo/open?top=5000', '/inventory/balance?top=500', '/inventory/in-stock?top=5000',
    '/inventory/low-stock?top=5000', `/production/orders?${range}`, '/production/orders/open?top=5000',
  ])('GET %s returns rows without a token', async (url) => {
    const { data } = await http.get(url);
    expect(data.items.length).toBeGreaterThan(3);
  });

  it('reports sample data, previews the email and only simulates sending', async () => {
    expect((await http.get('/health')).data).toMatchObject({ status: 'ok', sampleData: true });
    expect((await http.get('/email/preview')).data.html).toContain('Customer List');
    expect((await http.post('/email/verify')).data.message).toContain('no email is sent');
    expect((await http.post('/email/send-now', {})).data.ok).toBe(true);
  });

  it('answers a question with sample data', async () => {
    const { data } = await http.post('/ai/chat', { message: 'Find purchase order 1024' });
    expect(data.answer).toContain('Purchase Order 1024');
    expect(data.toolsUsed).toEqual(['get_document']);
  });

  it('keeps the real token check when sample data is off', async () => {
    const { DevAuthGuard } = await import('../src/auth/dev-auth.guard');
    const guard = new DevAuthGuard({ get: (k: string) => (({ USE_SAMPLE_DATA: false, DEV_BEARER_TOKEN: 'a-real-token-123456' }) as any)[k] } as unknown as ConfigService);
    const context: any = { switchToHttp: () => ({ getRequest: () => ({ headers: {} }) }) };
    expect(() => guard.canActivate(context)).toThrow();
  });
});
