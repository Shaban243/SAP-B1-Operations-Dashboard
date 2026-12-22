/**
 * Tools the AI Assistant may call. All are read-only. The names here are the only ones
 * AiService.executeAllowlisted will run; anything else the model asks for is rejected.
 * strict mode: every property is listed in "required", optional ones accept null.
 */
const DOC_TYPE_ENUM = [
  'sales_quotation', 'sales_order', 'delivery', 'sales_invoice', 'sales_credit_note',
  'purchase_order', 'grpo', 'purchase_invoice',
];

const fn = (name: string, description: string, properties: Record<string, unknown>) => ({
  type: 'function' as const,
  name,
  description,
  strict: true,
  parameters: { type: 'object', properties, required: Object.keys(properties), additionalProperties: false },
});

const nullableString = (description: string) => ({ type: ['string', 'null'], description });
const nullableInt = (description: string) => ({ type: ['integer', 'null'], description });

export const AI_TOOLS = [
  fn('search_documents',
    'Find SAP Business One documents (sales quotations, sales orders, deliveries, A/R invoices, A/R credit memos, purchase orders, GRPOs, A/P invoices). '
    + 'Filter by document number, customer/vendor code or name, posting-date range and status. Returns headers only, newest first.',
    {
      docType: { type: 'string', enum: DOC_TYPE_ENUM, description: 'Which kind of document to search.' },
      docNum: nullableInt('Exact SAP document number (DocNum), or null.'),
      partner: nullableString('Customer/vendor code (exact) or part of the name, or null.'),
      from: nullableString('Earliest posting date YYYY-MM-DD, or null.'),
      to: nullableString('Latest posting date YYYY-MM-DD, or null.'),
      status: { type: ['string', 'null'], enum: ['open', 'closed', 'cancelled', 'overdue', 'any', null], description: 'Document status filter, or null for any.' },
      top: nullableInt('How many documents to return, 1-50 (default 20).'),
    }),
  fn('get_document',
    'Open one SAP document by its document number and return the full header plus item lines (item, quantity, open quantity, price, line total, warehouse).',
    {
      docType: { type: 'string', enum: DOC_TYPE_ENUM, description: 'Kind of document.' },
      docNum: { type: 'integer', description: 'SAP document number (DocNum).' },
    }),
  fn('find_business_partners',
    'Look up customers and/or vendors by code or part of the name. Returns code, name, type, account balance and contact details.',
    {
      query: { type: 'string', description: 'Code or part of the name.' },
      type: { type: 'string', enum: ['customer', 'vendor', 'any'] },
    }),
  fn('find_items',
    'Look up inventory items by item code or part of the name. Returns stock on hand per warehouse, quantity on order from vendors and ordered by customers.',
    { query: { type: 'string', description: 'Item code or part of the item name.' } }),
  fn('get_customer_sales_summary',
    'Non-cancelled A/R invoice totals grouped by customer for a posting-date range. Use for "top customers" or "how much did X buy".',
    {
      from: { type: 'string', description: 'YYYY-MM-DD' },
      to: { type: 'string', description: 'YYYY-MM-DD' },
    }),
  fn('get_vendor_balances',
    'Vendors with the amount we currently owe them (open balance), highest first. Same numbers as the Vendor tab.',
    { top: nullableInt('How many vendors to return, 1-50 (default 20).') }),
  fn('get_open_grpos',
    'Goods receipt POs not yet fully invoiced (open GRPOs), with days overdue. Same data as the Purchase tab "Overdue GRPO" card.',
    { overdueOnly: { type: 'boolean', description: 'true = only GRPOs past their due date.' } }),
  fn('get_low_stock_items',
    'Items at or below their SAP minimum inventory level (per warehouse when set there), biggest shortage first. Same data as the Inventory tab.',
    { top: nullableInt('How many rows to return, 1-50 (default 25).') }),
];
