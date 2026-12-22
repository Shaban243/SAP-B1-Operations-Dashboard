/**
 * Built-in assistant used with sample data (AI_PROVIDER=keyword). It is NOT a language model: it matches keywords,
 * picks one of the same read-only tools the AI models use, and formats the result as a table.
 * This lets anyone try the assistant without an API key or a model download.
 */
export interface PlannedCall { tool: string; args: Record<string, unknown> }
export type Plan = { answer: string } | { calls: PlannedCall[] };

const HELP = `I'm the built-in assistant. I match keywords, so short and direct questions work best. Try:

- Show open sales orders from this month
- Find purchase order 1024
- Invoices for customer C0003
- Top 10 customers by invoiced amount this year
- Which items are below minimum stock?
- Stock of Biker Jacket
- How much do we owe our top vendors?`;

const EXPLANATIONS: [RegExp, string][] = [
  [/grpo/, 'The **Overdue GRPO** card counts goods receipt POs (goods already received from a vendor) that are still open past their due date because they have not been fully invoiced yet. See the **Purchase** tab for the list.'],
  [/amount due|receivable/, '**Amount Due** is the total of customer invoices minus what has been paid so far. Cancelled invoices are left out.'],
  [/open balance|payable/, '**Open balance** is what the company still owes a vendor. SAP stores it as a credit, so the dashboard flips the sign to show it as a positive number.'],
  [/low stock|minimum/, 'An item is **low stock** when its quantity is at or below the minimum level set in SAP, checked for each warehouse.'],
  [/in process|released|planned|production/, 'Production orders move from **Planned** to **Released**, then **In Process** once some quantity is reported, and finally **Closed**.'],
];

const DOC_TYPES: [RegExp, string][] = [
  [/purchase invoice|vendor invoice|\bap invoices?\b|a\/p invoice/, 'purchase_invoice'],
  [/purchase orders?|\bpos?\b/, 'purchase_order'],
  [/sales orders?|\bsos?\b/, 'sales_order'],
  [/\bgrpos?\b|goods receipt/, 'grpo'],
  [/quotations?|quotes?/, 'sales_quotation'],
  [/deliver(y|ies)/, 'delivery'],
  [/credit (memo|note)s?/, 'sales_credit_note'],
  [/invoices?/, 'sales_invoice'],
];

const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Turns "this month", "last month", "today", ... into dates. */
export function dateRange(text: string, today: string): { from: string; to: string } | null {
  const now = new Date(`${today}T00:00:00Z`);
  const y = now.getUTCFullYear(), m = now.getUTCMonth();
  if (/\btoday\b/.test(text)) return { from: today, to: today };
  if (/this month/.test(text)) return { from: iso(new Date(Date.UTC(y, m, 1))), to: today };
  if (/last month/.test(text)) return { from: iso(new Date(Date.UTC(y, m - 1, 1))), to: iso(new Date(Date.UTC(y, m, 0))) };
  if (/this year/.test(text)) return { from: `${y}-01-01`, to: today };
  if (/last year/.test(text)) return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` };
  const days = text.match(/last (\d{1,3}) days/);
  if (days) return { from: iso(new Date(now.getTime() - Number(days[1]) * 86_400_000)), to: today };
  return null;
}

/** Customer or vendor in the question: a code such as C0003, or a name written with capital letters after "for" / "from". */
function partnerIn(message: string): string | null {
  const code = message.match(/\b[CV]\d{4}\b/i);
  if (code) return code[0].toUpperCase();
  const name = message.match(/\b(?:for|from|by|to)\s+(?:(?:the\s+)?(?:customer|vendor|supplier)\s+)?([A-Z][\w']*(?:\s+(?:&|[A-Z][\w']*))*)/);
  return name && !/^(SAP|PKR)$/.test(name[1]) ? name[1] : null;
}

export function planQuestion(message: string, today: string): Plan {
  const text = message.toLowerCase().trim();
  const range = dateRange(text, today);
  const topN = Number(text.match(/\btop (\d{1,2})\b/)?.[1]) || null;

  if (/\bmeans?\b|\bexplain\b|what (is|are|does) (the|a|an)?\s*(amount|open balance|low stock|overdue grpo card|production status)/.test(text)) {
    const hit = EXPLANATIONS.find(([re]) => re.test(text));
    if (hit) return { answer: hit[1] };
  }
  if (/\b(create|add|change|update|edit|delete|cancel|approve)\b/.test(text) && !/cancelled/.test(text)) {
    return { answer: 'I can only read data. Creating, changing or deleting SAP records is not possible from this dashboard.' };
  }

  const docType = DOC_TYPES.find(([re]) => re.test(text))?.[1];
  const number = Number(text.replace(/\b(in|year|top|last)\s+\d+/g, '').match(/(?:^|[^\w-])(\d{3,6})\b/)?.[1]) || null;

  if (/top .*customers?|best customers?|customers? by|sales summary/.test(text)) {
    const r = range ?? { from: `${today.slice(0, 4)}-01-01`, to: today };
    return { calls: [{ tool: 'get_customer_sales_summary', args: { ...r, top: topN ?? 10 } }] };
  }
  if (/\bowe\b|vendor balances?|payables?|top .*(vendors?|suppliers?)/.test(text)) {
    return { calls: [{ tool: 'get_vendor_balances', args: { top: topN ?? 10 } }] };
  }
  if (/low stock|below .*(minimum|min\b)|minimum stock|reorder|running out/.test(text)) {
    return { calls: [{ tool: 'get_low_stock_items', args: { top: topN ?? 25 } }] };
  }
  if (docType && number) return { calls: [{ tool: 'get_document', args: { docType, docNum: number } }] };
  if (docType === 'grpo') return { calls: [{ tool: 'get_open_grpos', args: { overdueOnly: /overdue|late/.test(text) } }] };
  if (docType) {
    const status = ['overdue', 'cancelled', 'closed', 'open'].find((s) => text.includes(s)) ?? null;
    return { calls: [{ tool: 'search_documents', args: { docType, docNum: null, partner: partnerIn(message), from: range?.from ?? null, to: range?.to ?? null, status, top: topN ?? 15 } }] };
  }

  const itemCode = message.match(/\b[A-Z]{2}-\d{4}\b/i)?.[0];
  if (itemCode) return { calls: [{ tool: 'find_items', args: { query: itemCode.toUpperCase() } }] };
  const item = text.match(/(?:stock|quantity) (?:of|for|on)\s+(.+?)[?.!]*$|(?:find|show|search)\s+items?\s+(.+?)[?.!]*$|how many\s+(.+?)\s+(?:do we|are|in)\b/);
  if (item) return { calls: [{ tool: 'find_items', args: { query: (item[1] ?? item[2] ?? item[3]).replace(/s$/, '') } }] };

  const partner = text.match(/(customers?|vendors?|suppliers?)\s+(?:named |called |code )?(.+?)[?.!]*$/);
  if (partner) return { calls: [{ tool: 'find_business_partners', args: { query: partner[2], type: partner[1].startsWith('customer') ? 'customer' : 'vendor' } }] };

  if (number) {
    return { calls: ['sales_order', 'purchase_order', 'sales_invoice', 'purchase_invoice', 'grpo', 'delivery', 'sales_quotation'].map((t) => ({ tool: 'get_document', args: { docType: t, docNum: number } })) };
  }
  return { answer: HELP };
}

/* ----------------------------- formatting ---------------------------- */

const money = (v: unknown, currency = 'PKR') => `${currency} ${Math.round(Number(v) || 0).toLocaleString('en-US')}`;
const qty = (v: unknown) => (Number(v) || 0).toLocaleString('en-US');
const date = (v: unknown) => {
  const d = new Date(String(v ?? ''));
  return Number.isNaN(d.getTime()) ? '-' : `${String(d.getUTCDate()).padStart(2, '0')}-${d.toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })}-${d.getUTCFullYear()}`;
};
const cell = (v: unknown) => String(v ?? '-').replace(/\|/g, '/');
const table = (head: string[], rows: unknown[][]) =>
  [`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((r) => `| ${r.map(cell).join(' | ')} |`)].join('\n');

export function formatResult(tool: string, args: Record<string, unknown>, result: any): string {
  switch (tool) {
    case 'search_documents': {
      if (!result.count) return `I found no matching ${result.documentType} records. Try another status or a wider date range.`;
      const rows = result.documents.map((d: any) => [d.DocNum, date(d.DocDate), d.CardName, date(d.DocDueDate), money(d.DocTotal, d.DocCurrency), d.Status]);
      return `**${result.documentType}**: ${result.count} shown, newest first.\n\n${table(['Doc No', 'Date', 'Partner', 'Due', 'Total', 'Status'], rows)}`;
    }
    case 'get_document': {
      const d = result.documents?.[0];
      if (!d) return `I could not find ${result.documentType} ${args.docNum}. Check the number or the document type.`;
      const lines = d.Lines.map((l: any) => [l.ItemCode, l.ItemDescription, `${qty(l.Quantity)} ${l.UoMCode ?? ''}`, money(l.UnitPrice, d.DocCurrency), money(l.LineTotal, d.DocCurrency), l.WarehouseCode]);
      return `**${result.documentType} ${d.DocNum}** for ${d.CardName} (${d.CardCode})\n\n- Date: ${date(d.DocDate)}, due ${date(d.DocDueDate)}\n- Total: ${money(d.DocTotal, d.DocCurrency)}, including tax ${money(d.VatSum, d.DocCurrency)}\n- Status: **${d.Status}**\n\n${table(['Item', 'Description', 'Quantity', 'Price', 'Line total', 'Warehouse'], lines)}`;
    }
    case 'get_customer_sales_summary': {
      const list = result.customers.slice(0, Number(args.top) || 10);
      if (!list.length) return `There are no invoices from ${date(args.from)} to ${date(args.to)}.`;
      return `**Top ${list.length} customers** by invoiced amount, ${date(args.from)} to ${date(args.to)}:\n\n${table(['No', 'Customer', 'Invoices', 'Invoiced'], list.map((c: any, i: number) => [i + 1, c.customerName ? `${c.customerName} (${c.customerCode})` : c.customerCode, c.invoiceCount, money(c.documentTotal)]))}`;
    }
    case 'get_vendor_balances':
      return `We owe money to **${result.withBalance}** of ${result.vendorCount} vendors. Highest balances:\n\n${table(['Vendor', 'Name', 'Amount owed'], result.vendors.map((v: any) => [v.CardCode, v.CardName, money(v.OpenBalance)]))}`;
    case 'get_open_grpos':
      if (!result.count) return 'There are no matching open GRPOs.';
      return `**${result.count} ${args.overdueOnly ? 'overdue' : 'open'} GRPOs** not yet fully invoiced:\n\n${table(['GRPO', 'Date', 'Vendor', 'Due', 'Days overdue', 'Total'], result.grpos.slice(0, 20).map((g: any) => [g.DocNum, date(g.DocDate), g.CardName, date(g.DocDueDate), g.DaysOverdue, money(g.DocTotal, g.DocCurrency)]))}`;
    case 'get_low_stock_items':
      if (!result.count) return 'No items are at or below their minimum level.';
      return `**${result.count} items** are at or below their minimum level, biggest shortage first:\n\n${table(['Item', 'Name', 'Warehouse', 'In stock', 'Minimum', 'Shortage'], result.items.map((i: any) => [i.ItemCode, i.ItemName, i.Warehouse, qty(i.QuantityOnStock), qty(i.MinInventory), qty(i.Shortage)]))}`;
    case 'find_items':
      if (!result.count) return `I found no item matching "${args.query}". Try part of the name or an item code such as FL-1001.`;
      return `**${result.count} item${result.count === 1 ? '' : 's'}** matching "${args.query}":\n\n${table(['Item', 'Name', 'In stock', 'Unit', 'By warehouse'], result.items.map((i: any) => [i.ItemCode, i.ItemName, qty(i.QuantityOnStock), i.InventoryUOM, i.Warehouses.map((w: any) => `${w.WarehouseCode} ${qty(w.InStock)}`).join(', ') || 'none']))}`;
    case 'find_business_partners':
      if (!result.count) return `I found nobody matching "${args.query}". Try part of the name or a code such as C0003.`;
      return `**${result.count} match${result.count === 1 ? '' : 'es'}** for "${args.query}":\n\n${table(['Code', 'Name', 'Type', 'City', 'Balance'], result.partners.map((p: any) => [p.CardCode, p.CardName, p.CardType === 'cSupplier' ? 'Vendor' : 'Customer', p.City, money(Math.abs(Number(p.CurrentAccountBalance) || 0))]))}`;
    default:
      return HELP;
  }
}
