import { SapSearchService, documentStatus } from '../src/ai/sap-search.service';
import { AiService, normaliseArgs, stripThinking } from '../src/ai/ai.service';

const openaiCfg: any = { get: (k: string) => ({ AI_PROVIDER: 'openai', OPENAI_API_KEY: 'sk-test', OPENAI_MODEL: 'gpt-5.5' } as any)[k] };
const ollamaCfg: any = { get: (k: string) => ({ AI_PROVIDER: 'ollama', OLLAMA_MODEL: 'qwen3:8b' } as any)[k] };

function fakeSap(version: 1 | 2 = 2) {
  const calls: { entity: string; params: Record<string, string | number> }[] = [];
  const sap: any = {
    serviceLayerVersion: version,
    getPaged: jest.fn(async (entity: string, params: Record<string, string | number>) => {
      calls.push({ entity, params });
      return { items: [{ DocNum: 101, DocDate: '2026-11-02', CardCode: 'C001', CardName: 'Acme', DocTotal: 500, DocumentStatus: 'bost_Open', Cancelled: 'tNO', DocDueDate: '2099-01-01' }], pagesRead: 1, truncated: false };
    }),
    get: jest.fn(async () => ({ value: [{ DocNum: 101, CardName: 'Acme', DocumentStatus: 'bost_Close', Cancelled: 'tNO', DocumentLines: [{ LineNum: 0, ItemCode: 'A1', Quantity: 2, LineTotal: 50, Secret: 'x' }] }] })),
  };
  return { sap, calls };
}

describe('SapSearchService', () => {
  it('builds a sales order search filter (v2)', async () => {
    const { sap, calls } = fakeSap(2);
    const s = new SapSearchService(sap);
    const r = await s.searchDocuments({ docType: 'sales_order', docNum: null, partner: "o'neil", from: '2026-01-01', to: null, status: 'open', top: 5 });
    expect(calls[0].entity).toBe('Orders');
    const f = String(calls[0].params['$filter']);
    expect(f).toContain("contains(CardName,'o''neil')");
    expect(f).toContain("CardCode eq 'O''NEIL'");
    expect(f).toContain('DocDate ge 2026-01-01');
    expect(f).toContain("DocumentStatus eq 'bost_Open'");
    expect(r.documents[0].Status).toBe('Open');
  });
  it('uses substringof and quoted dates on v1', async () => {
    const { sap, calls } = fakeSap(1);
    await new SapSearchService(sap).searchDocuments({ docType: 'purchase_order', docNum: 7, partner: 'abc', from: '2026-01-01', to: '2026-02-01' });
    const f = String(calls[0].params['$filter']);
    expect(calls[0].entity).toBe('PurchaseOrders');
    expect(f).toContain("substringof('abc',CardName)");
    expect(f).toContain("DocDate le '2026-02-01'");
    expect(f).toContain('DocNum eq 7');
  });
  it('rejects unknown document types and bad dates', async () => {
    const { sap } = fakeSap();
    const s = new SapSearchService(sap);
    await expect(s.searchDocuments({ docType: 'Users' })).rejects.toThrow();
    await expect(s.searchDocuments({ docType: 'sales_order', from: "2026-01-01' or 1 eq 1" })).rejects.toThrow();
  });
  it('returns a document with trimmed lines', async () => {
    const { sap } = fakeSap();
    const r = await new SapSearchService(sap).getDocument('sales_order', 101);
    expect(r.documents[0].Status).toBe('Closed');
    expect(r.documents[0].Lines[0]).toEqual({ LineNum: 0, ItemCode: 'A1', Quantity: 2, LineTotal: 50 });
  });
  it('computes status', () => {
    expect(documentStatus({ Cancelled: 'tYES' }, '2026-01-01')).toBe('Cancelled');
    expect(documentStatus({ DocumentStatus: 'bost_Open', DocDueDate: '2025-12-01' }, '2026-01-01')).toBe('Overdue');
  });
});

describe('AiService tool loop', () => {
  it('runs a tool call and returns the final answer', async () => {
    const { sap } = fakeSap();
    const search = new SapSearchService(sap);
    const config: any = openaiCfg;
    const audit: any = { record: jest.fn() };
    const ai = new AiService(config, {} as any, {} as any, {} as any, {} as any, search, audit);
    const create = jest.fn()
      .mockResolvedValueOnce({ id: 'r1', output: [{ type: 'function_call', name: 'search_documents', call_id: 'c1', arguments: JSON.stringify({ docType: 'sales_order', docNum: 101, partner: null, from: null, to: null, status: null, top: null }) }] })
      .mockResolvedValueOnce({ id: 'r2', output: [{ type: 'message' }], output_text: 'SO 101 is open.' });
    (ai as any).openai = { responses: { create } };
    const r = await ai.chat('find SO 101', [{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }], 'u', 'MANAGEMENT');
    expect(r.answer).toBe('SO 101 is open.');
    expect(r.reply).toBe(r.answer);
    expect(r.toolsUsed).toEqual(['search_documents']);
    const second = create.mock.calls[1][0];
    expect(second.store).toBe(false);
    expect(second.input.find((i: any) => i.type === 'function_call_output').output).toContain('Acme');
  });
  it('blocks purchase data for the SALES role', async () => {
    const { sap } = fakeSap();
    const ai = new AiService(openaiCfg, {} as any, {} as any, {} as any, {} as any, new SapSearchService(sap), { record: jest.fn() } as any);
    const create = jest.fn()
      .mockResolvedValueOnce({ id: 'r1', output: [{ type: 'function_call', name: 'search_documents', call_id: 'c1', arguments: JSON.stringify({ docType: 'purchase_order' }) }] })
      .mockResolvedValueOnce({ id: 'r2', output: [], output_text: 'no access' });
    (ai as any).openai = { responses: { create } };
    await ai.chat('POs', [], 'u', 'SALES');
    expect(create.mock.calls[1][0].input.find((i: any) => i.type === 'function_call_output').output).toContain('role');
    expect(sap.getPaged).not.toHaveBeenCalled();
  });
});

describe('AiService with Ollama (free local model)', () => {
  it('runs tools through chat completions and strips <think>', async () => {
    const { sap, calls } = fakeSap();
    const ai = new AiService(ollamaCfg, {} as any, {} as any, {} as any, {} as any, new SapSearchService(sap), { record: jest.fn() } as any);
    const create = jest.fn()
      .mockResolvedValueOnce({ choices: [{ message: { role: 'assistant', content: '', tool_calls: [{ id: 't1', type: 'function', function: { name: 'search_documents', arguments: JSON.stringify({ docType: 'Purchase Order', docNum: '1024', partner: '', status: 'null' }) } }] } }] })
      .mockResolvedValueOnce({ choices: [{ message: { role: 'assistant', content: '<think>hmm</think>PO 1024 is open.' } }] });
    (ai as any).openai = { chat: { completions: { create } } };
    const r = await ai.chat('find PO 1024', [], 'u', 'MANAGEMENT');
    expect(r.answer).toBe('PO 1024 is open.');
    expect(r.toolsUsed).toEqual(['search_documents']);
    expect(calls[0].entity).toBe('PurchaseOrders');
    expect(String(calls[0].params['$filter'])).toBe('DocNum eq 1024');
    const msgs = create.mock.calls[1][0].messages;
    expect(msgs[0].role).toBe('system');
    expect(msgs.find((m: any) => m.role === 'tool').tool_call_id).toBe('t1');
  });
  it('explains when Ollama is not running', async () => {
    const ai = new AiService(ollamaCfg, {} as any, {} as any, {} as any, {} as any, {} as any, { record: jest.fn() } as any);
    (ai as any).openai = { chat: { completions: { create: jest.fn().mockRejectedValue(new Error('Connection error.')) } } };
    await expect(ai.chat('hi', [], 'u', 'MANAGEMENT')).rejects.toThrow(/Ollama/);
  });
  it('cleans model arguments', () => {
    expect(normaliseArgs({ docNum: '#5021', top: 'null', partner: '', status: 'any', type: 'any' })).toEqual({ docNum: 5021, top: null, partner: null, status: 'any', type: 'any' });
    expect(stripThinking('<think>x</think>\nHello')).toBe('Hello');
  });
});
