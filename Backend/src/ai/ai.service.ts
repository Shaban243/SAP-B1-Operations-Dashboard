import { BadGatewayException, ForbiddenException, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import { AI_TOOLS } from './tool-definitions';
import { SalesService } from '../sales/sales.service';
import { InventoryService } from '../inventory/inventory.service';
import { VendorsService } from '../vendors/vendors.service';
import { PurchaseService } from '../purchase/purchase.service';
import { AuditService } from '../audit/audit.service';
import { formatResult, planQuestion } from './keyword-assistant';
import { DOC_TYPES, DocType, SapSearchService } from './sap-search.service';

/** What the assistant knows about this application, so it can answer "where / how" questions too. */
const APP_KNOWLEDGE = `
About the Operations Workspace (this dashboard app):
- Frontend: React + Vite + Tailwind (http://localhost:5173). Backend: NestJS (http://localhost:3000/api), reads SAP Business One through the Service Layer. Everything is read-only.
- Sidebar tabs and their data:
  * Customer: customers (BusinessPartners, CardType cCustomer) and A/R invoices (Invoices). Cards: Amount Due (invoiced minus PaidToDate), Customers, Invoices, Amount Invoiced. Monthly sales bar and invoice donut (Received / Pending / Cancelled).
  * Vendor: suppliers (BusinessPartners, CardType cSupplier) with open balance from CurrentAccountBalance (SAP stores it as a credit, so the sign is flipped to show what we owe), plus A/P invoices (PurchaseInvoices).
  * Sales: sales dashboard from A/R invoices and the customer sales summary.
  * Purchase: purchase orders (PurchaseOrders). Status: Cancelled if Cancelled=tYES, Closed if DocumentStatus=bost_Close, Overdue if still open past DocDueDate, else Open. "Overdue GRPO" card = goods receipt POs (PurchaseDeliveryNotes) still open (not fully invoiced) past their due date.
  * Inventory: items in stock (sum of warehouse InStock > 0) and low stock (stock at or below the SAP minimum, per warehouse MinimalStock or item MinInventory).
  * Production: production orders (ProductionOrders) by status, plus every order not yet closed.
  * Finance: sample figures only, not connected to SAP yet.
- Document number = DocNum (what users see in SAP). DocEntry is SAP's internal key.
`.trim();

function instructions(today: string, appName: string) {
  return `You are the AI Assistant inside ${appName}, a dashboard for SAP Business One. Today is ${today}.
Your job: help staff find sales orders, purchase orders, invoices, deliveries, GRPOs, customers, vendors, items and stock, and explain the dashboard.

Rules:
- For any SAP fact (a document, amount, quantity, status, partner) call the tools. Never invent numbers or documents. If a tool returns nothing, say so and suggest another search (other document type, wider dates, part of the name).
- "SO" = sales order, "PO" = purchase order, "GRPO" = goods receipt PO, "AR invoice" = sales invoice, "AP invoice" = purchase invoice, "DN" = delivery.
- If the user gives only a number, try the most likely document type first; if not found, try the other types before giving up.
- Resolve relative dates ("last month", "this year") against today's date.
- Answer briefly. Show lists as a markdown table (Doc No, Date, Customer/Vendor, Total, Status, and other useful columns). Show amounts with thousands separators and the document currency. Use dates as DD-MMM-YYYY.
- For one document, give a short header summary and then a table of its lines.
- Do not add totals across different currencies. Invoice totals are document totals, not certified revenue.
- You are read-only: you cannot create, change, approve or delete anything in SAP. Say so if asked.
- Never ask for or reveal passwords, tokens or keys.

${APP_KNOWLEDGE}`;
}

const SALES_ROLES = ['MANAGEMENT', 'SALES', 'FINANCE'];
const PURCHASE_ROLES = ['MANAGEMENT', 'FINANCE', 'INVENTORY'];
const INVENTORY_ROLES = ['MANAGEMENT', 'INVENTORY', 'SALES'];
const MAX_TOOL_ROUNDS = 8;
const MAX_TOOL_OUTPUT_CHARS = 40_000;
/** Local models have a small context window, so tool results are kept shorter. */
const OLLAMA_TOOL_OUTPUT_CHARS = 12_000;

/** Removes <think>...</think> blocks that some local models (qwen3, deepseek-r1) put in their answer. */
export function stripThinking(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s\S]*?<\/think>/i, '').trim();
}

/**
 * Small local models sometimes send numbers as strings ("1024"), "null" as text, or empty strings.
 * Clean that up before the arguments reach the SAP lookups.
 */
export function normaliseArgs(args: any): any {
  if (!args || typeof args !== 'object') return {};
  const out: any = {};
  for (const [k, v] of Object.entries(args)) {
    let val: any = v;
    if (typeof val === 'string') {
      val = val.trim();
      if (val === '' || /^(null|none|undefined|any)$/i.test(val) && k !== 'status' && k !== 'type') val = null;
    }
    if ((k === 'docNum' || k === 'top') && val !== null && val !== undefined) {
      const n = Number(String(val).replace(/[^\d]/g, ''));
      val = Number.isInteger(n) && n > 0 ? n : null;
    }
    if (k === 'overdueOnly' && typeof val === 'string') val = /^(true|yes|1)$/i.test(val);
    if (k === 'docType' && typeof val === 'string') val = val.toLowerCase().replace(/[\s-]+/g, '_');
    out[k] = val;
  }
  return out;
}

function allow(role: string, roles: string[]) {
  if (!roles.includes(role)) throw new ForbiddenException('Your role cannot read this data.');
}
const nullableTop = (v: unknown, max: number, dflt: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 ? Math.min(n, max) : dflt;
};

@Injectable()
export class AiService {
  private readonly provider: 'keyword' | 'ollama' | 'openai';
  private readonly appName: string;
  private readonly openai: OpenAI;
  private readonly apiKey: string;
  private readonly model: string;
  private readonly logger = new Logger(AiService.name);
  constructor(
    config: ConfigService,
    private readonly sales: SalesService,
    private readonly inventory: InventoryService,
    private readonly vendors: VendorsService,
    private readonly purchase: PurchaseService,
    private readonly search: SapSearchService,
    private readonly audit: AuditService,
  ) {
    const provider = String(config.get('AI_PROVIDER') ?? 'ollama').toLowerCase();
    this.provider = provider === 'openai' || provider === 'keyword' ? provider : 'ollama';
    this.appName = String(config.get('APP_NAME') ?? 'SAP B1 Operations Dashboard');
    if (this.provider !== 'openai') {
      // Ollama serves an OpenAI-compatible API on this PC. Free, nothing leaves the machine, no key needed.
      this.apiKey = 'ollama';
      this.model = String(config.get('OLLAMA_MODEL') ?? 'qwen3:8b');
      this.openai = new OpenAI({
        apiKey: 'ollama', baseURL: String(config.get('OLLAMA_BASE_URL') ?? 'http://localhost:11434/v1'),
        timeout: 300_000, maxRetries: 0,
      });
    } else {
      this.apiKey = String(config.get('OPENAI_API_KEY') ?? '');
      this.model = String(config.get('OPENAI_MODEL') ?? 'gpt-5.5');
      this.openai = new OpenAI({ apiKey: this.apiKey || 'missing', timeout: 90_000 });
    }
    this.logger.log(`AI Assistant provider: ${this.provider}${this.provider === 'keyword' ? ' (built-in keyword assistant, no AI model)' : ` (model ${this.model})`}`);
  }

  async chat(message: string, history: { role: 'user' | 'assistant'; content: string }[], actor: string, role: string) {
    if (this.provider === 'keyword') return this.chatKeywords(message, actor, role);
    if (this.provider === 'ollama') return this.chatOllama(message, history, actor, role);
    if (!this.apiKey || /^replace/i.test(this.apiKey)) {
      throw new ServiceUnavailableException('The AI Assistant needs a real OPENAI_API_KEY in the backend .env file (or set AI_PROVIDER=ollama for the free local model). Restart the backend after changing .env.');
    }
    const model = this.model;
    // Reasoning models (gpt-5*, o-series) need their reasoning passed back between tool rounds when store=false.
    const isReasoning = /^(gpt-5|o\d)/i.test(model);
    const today = new Date().toISOString().slice(0, 10);

    // Conversation kept here (store=false: nothing is saved at OpenAI between requests).
    const input: any[] = [
      ...history.slice(-20).map((h) => ({ role: h.role, content: h.content })),
      { role: 'user', content: message },
    ];
    const toolsUsed: string[] = [];

    let response: any;
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      response = await this.callModel({
        model,
        store: false,
        instructions: instructions(today, this.appName),
        input,
        tools: AI_TOOLS as any,
        tool_choice: round === MAX_TOOL_ROUNDS ? 'none' : 'auto',
        ...(isReasoning ? { include: ['reasoning.encrypted_content'] } : {}),
      });
      const calls = (response.output ?? []).filter((item: any) => item.type === 'function_call');
      if (!calls.length) break;
      input.push(...response.output);
      for (const call of calls) {
        const output = await this.runTool(call.name, call.arguments, actor, role, toolsUsed, MAX_TOOL_OUTPUT_CHARS);
        input.push({ type: 'function_call_output', call_id: call.call_id, output });
      }
    }

    const answer = String(response?.output_text ?? '').trim() || 'I could not produce an answer. Please rephrase the question.';
    return { answer, reply: answer, toolsUsed: [...new Set(toolsUsed)], responseId: response?.id };
  }

  /** No AI model: keywords choose one of the same allowlisted, role-checked tools. Default with sample data. */
  private async chatKeywords(message: string, actor: string, role: string) {
    const reply = (answer: string, toolsUsed: string[] = []) => ({ answer, reply: answer, toolsUsed });
    const plan = planQuestion(message, new Date().toISOString().slice(0, 10));
    if ('answer' in plan) return reply(plan.answer);
    let last = '';
    for (const { tool, args } of plan.calls) {
      try {
        const result: any = await this.executeAllowlisted(tool, args, role);
        this.audit.record(actor, `ai.tool.${tool}`, 'SUCCESS');
        last = formatResult(tool, args, result);
        if (tool !== 'get_document' || result.found) return reply(last, [tool]);
      } catch (error) {
        this.audit.record(actor, `ai.tool.${tool}`, 'FAILURE');
        return reply(`I could not do that: ${String((error as Error)?.message ?? 'the request failed')}`);
      }
    }
    return reply(plan.calls.length > 1 ? `I found no document with number ${plan.calls[0].args.docNum}.` : last);
  }

  /** Free local model through Ollama's OpenAI-compatible Chat Completions API (with tool calling). */
  private async chatOllama(message: string, history: { role: 'user' | 'assistant'; content: string }[], actor: string, role: string) {
    const today = new Date().toISOString().slice(0, 10);
    const messages: any[] = [
      { role: 'system', content: `${instructions(today, this.appName)}\n\nCall a tool whenever the question needs SAP data. Pass null for filters you do not need.` },
      // Local models have a smaller memory: keep the last few turns only.
      ...history.slice(-8).map((h) => ({ role: h.role, content: h.content.slice(0, 4000) })),
      { role: 'user', content: message },
    ];
    const tools = AI_TOOLS.map((t) => ({
      type: 'function' as const,
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
    const toolsUsed: string[] = [];
    let answer = '';
    for (let round = 0; round <= MAX_TOOL_ROUNDS; round++) {
      const last = round === MAX_TOOL_ROUNDS;
      const res: any = await this.callOllama({ model: this.model, messages, ...(last ? {} : { tools }), temperature: 0.2 });
      const msg = res?.choices?.[0]?.message ?? {};
      const calls: any[] = Array.isArray(msg.tool_calls) ? msg.tool_calls : [];
      if (!calls.length || last) {
        answer = stripThinking(String(msg.content ?? ''));
        break;
      }
      messages.push({ role: 'assistant', content: msg.content ?? '', tool_calls: calls });
      for (const call of calls) {
        const name = call?.function?.name;
        const output = await this.runTool(name, call?.function?.arguments, actor, role, toolsUsed, OLLAMA_TOOL_OUTPUT_CHARS);
        messages.push({ role: 'tool', tool_call_id: call.id, name, content: output });
      }
    }
    answer = answer.trim() || 'I could not produce an answer. Please rephrase the question, for example with a document number or a customer name.';
    return { answer, reply: answer, toolsUsed: [...new Set(toolsUsed)] };
  }

  private async callOllama(body: any) {
    try {
      return await this.openai.chat.completions.create(body);
    } catch (e: any) {
      const status = e?.status;
      const msg = String(e?.error?.message ?? e?.message ?? 'Ollama request failed').slice(0, 300);
      this.logger.error(`Ollama error${status ? ` [HTTP ${status}]` : ''}: ${msg}`);
      if (!status) {
        throw new ServiceUnavailableException('Cannot reach Ollama on this PC. Make sure Ollama is installed and running (Ollama icon in the Windows tray, or run "ollama serve"), then try again.');
      }
      if (status === 404 || /not found/i.test(msg)) {
        throw new ServiceUnavailableException(`The AI model "${body.model}" is not downloaded yet. Open Command Prompt and run: ollama pull ${body.model}`);
      }
      if (/does not support tools/i.test(msg)) {
        throw new ServiceUnavailableException(`The model "${body.model}" cannot use tools. Set OLLAMA_MODEL=qwen3:8b (or qwen2.5:7b / llama3.1:8b) in the backend .env and restart.`);
      }
      throw new BadGatewayException(`Ollama error: ${msg}`);
    }
  }

  /** Runs one allowlisted tool and returns its JSON text for the model (errors are returned, not thrown). */
  private async runTool(name: string, rawArgs: unknown, actor: string, role: string, toolsUsed: string[], maxChars: number) {
    try {
      const args = typeof rawArgs === 'string' ? JSON.parse(rawArgs || '{}') : (rawArgs ?? {});
      const result = await this.executeAllowlisted(String(name), normaliseArgs(args), role);
      toolsUsed.push(String(name));
      this.audit.record(actor, `ai.tool.${name}`, 'SUCCESS');
      const output = JSON.stringify(result);
      if (output.length <= maxChars) return output;
      return JSON.stringify({ note: 'Result was too large and was cut. Show what is here and suggest narrowing the search.', partial: output.slice(0, maxChars) });
    } catch (error) {
      this.audit.record(actor, `ai.tool.${String(name).slice(0, 60)}`, 'FAILURE');
      const reason = String((error as any)?.response?.message ?? (error as Error)?.message ?? 'failed').slice(0, 400);
      this.logger.warn(`AI tool ${String(name).slice(0, 60)} failed: ${reason}`);
      return JSON.stringify({ error: reason });
    }
  }

  private async callModel(body: any) {
    try {
      return await this.openai.responses.create(body);
    } catch (e: any) {
      const status = e?.status;
      const msg = String(e?.error?.message ?? e?.message ?? 'OpenAI request failed').slice(0, 300);
      this.logger.error(`OpenAI error${status ? ` [HTTP ${status}]` : ''}: ${msg}`);
      if (status === 401) throw new ServiceUnavailableException('OpenAI rejected the API key. Check OPENAI_API_KEY in the backend .env.');
      if (status === 404) throw new ServiceUnavailableException(`OpenAI model "${body.model}" is not available to this key. Change OPENAI_MODEL in the backend .env.`);
      if (status === 429) throw new ServiceUnavailableException('OpenAI rate limit or quota reached. Try again in a minute or check the OpenAI billing page.');
      throw new BadGatewayException(`OpenAI error: ${msg}`);
    }
  }

  private docArea(docType: string) {
    const def = (DOC_TYPES as Record<string, { area: string }>)[docType];
    return def?.area === 'purchase' ? PURCHASE_ROLES : SALES_ROLES;
  }

  private async executeAllowlisted(name: string, args: any, role: string): Promise<unknown> {
    // Explicit switch is the execution allowlist. Never eval or dispatch arbitrary names.
    switch (name) {
      case 'search_documents':
        allow(role, this.docArea(args.docType));
        return this.search.searchDocuments(args);
      case 'get_document':
        allow(role, this.docArea(args.docType));
        return this.search.getDocument(args.docType as DocType, Number(args.docNum));
      case 'find_business_partners': {
        const type = ['customer', 'vendor'].includes(args.type) ? args.type : 'any';
        allow(role, type === 'customer' ? ['MANAGEMENT', 'SALES', 'FINANCE'] : type === 'vendor' ? PURCHASE_ROLES : ['MANAGEMENT', 'FINANCE']);
        return this.search.findBusinessPartners(String(args.query ?? ''), type);
      }
      case 'find_items':
        allow(role, INVENTORY_ROLES.concat('FINANCE'));
        return this.search.findItems(String(args.query ?? ''));
      case 'get_customer_sales_summary': {
        allow(role, SALES_ROLES);
        const r = await this.sales.customerSummary(String(args.from), String(args.to));
        const customers = [...r.customers].sort((a, b) => b.documentTotal - a.documentTotal);
        return { ...r, customerCount: customers.length, customers: customers.slice(0, 50), ...(customers.length > 50 ? { note: 'Top 50 customers shown.' } : {}) };
      }
      case 'get_vendor_balances': {
        allow(role, PURCHASE_ROLES);
        const r = await this.vendors.vendors(5000);
        const top = nullableTop(args.top, 50, 20);
        const rows = r.items
          .filter((v) => typeof v.OpenBalance === 'number' && v.OpenBalance !== 0)
          .sort((a, b) => Number(b.OpenBalance) - Number(a.OpenBalance))
          .map((v) => ({ CardCode: v.CardCode, CardName: v.CardName, OpenBalance: v.OpenBalance }));
        return { vendorCount: r.items.length, withBalance: rows.length, vendors: rows.slice(0, top), note: 'Positive OpenBalance = amount we owe the vendor.' };
      }
      case 'get_open_grpos': {
        allow(role, PURCHASE_ROLES);
        const r = await this.purchase.openGrpos(5000);
        const rows = r.items.filter((g) => !args.overdueOnly || g.Status === 'Overdue');
        return {
          count: rows.length,
          grpos: rows.slice(0, 50).map((g) => ({
            DocNum: g.DocNum, DocDate: g.DocDate, DocDueDate: g.DocDueDate, CardCode: g.CardCode, CardName: g.CardName,
            DocTotal: g.DocTotal, DocCurrency: g.DocCurrency, Status: g.Status, DaysOverdue: g.DaysOverdue,
          })),
          ...(rows.length > 50 ? { note: 'First 50 shown, oldest due date first.' } : {}),
        };
      }
      case 'get_low_stock_items': {
        allow(role, INVENTORY_ROLES);
        const r = await this.inventory.lowStock(5000);
        const top = nullableTop(args.top, 50, 25);
        return { count: r.items.length, items: r.items.slice(0, top) };
      }
      default:
        this.logger.warn(`Rejected unknown model tool name: ${String(name).slice(0, 80)}`);
        throw new Error('Unknown tool');
    }
  }
}
