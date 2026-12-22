import { z } from 'zod';

const schema = z.object({
  // true = built-in sample data, no SAP, no token, no emails. See withSampleSettings below for when it is left empty.
  USE_SAMPLE_DATA: z.enum(['true', 'false']).transform((v) => v === 'true'),
  APP_NAME: z.string().min(1).default('SAP B1 Operations Dashboard'),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  // AI Assistant: 'keyword' = built-in keyword assistant, no AI model (default with sample data), 'ollama' = free local model, 'openai' = paid OpenAI API.
  AI_PROVIDER: z.enum(['keyword', 'ollama', 'openai']).default('ollama'),
  OLLAMA_BASE_URL: z.string().url().default('http://localhost:11434/v1'),
  OLLAMA_MODEL: z.string().min(1).default('qwen3:8b'),
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_MODEL: z.string().min(1).default('gpt-5.5'),
  SAP_BASE_URL: z.string().url().refine((v) => v.startsWith('https://'), 'SAP_BASE_URL must use HTTPS'),
  SAP_COMPANY_DB: z.string().min(1),
  SAP_USERNAME: z.string().min(1),
  SAP_PASSWORD: z.string().min(1),
  SAP_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(15000),
  SAP_PAGE_SIZE: z.coerce.number().int().min(1).max(500).default(100),
  SAP_MAX_PAGES: z.coerce.number().int().min(1).max(100).default(20),
  SAP_SESSION_REFRESH_SKEW_SECONDS: z.coerce.number().int().min(0).max(3600).default(60),
  SAP_CUSTOMERS_ENTITY: z.string().default('BusinessPartners'),
  SAP_CUSTOMERS_SELECT: z.string().min(1).default('CardCode,CardName'),
  SAP_CUSTOMERS_KEY: z.string().min(1).default('CardCode'),
  SAP_INVOICES_ENTITY: z.string().default('Invoices'),
  SAP_INVOICES_SELECT: z.string().min(1).default('DocEntry,DocNum,DocDate,CardCode,CardName,DocTotal,DocCurrency,Cancelled,PaidToDate'),
  SAP_INVOICES_KEY: z.string().min(1).default('DocEntry'),
  SAP_INVENTORY_ENTITY: z.string().default('Items'),
  SAP_INVENTORY_SELECT: z.string().min(1).default('ItemCode,ItemName,QuantityOnStock'),
  SAP_INVENTORY_KEY: z.string().min(1).default('ItemCode'),
  SAP_INVOICE_DATE_FIELD: z.string().min(1).default('DocDate'),
  SAP_INVOICE_CUSTOMER_FIELD: z.string().min(1).default('CardCode'),
  SAP_INVOICE_TOTAL_FIELD: z.string().min(1).default('DocTotal'),
  SAP_INVOICE_CANCELED_FIELD: z.string().min(1).default('Cancelled'),
  SAP_INVENTORY_QTY_FIELD: z.string().min(1).default('QuantityOnStock'),
  // Vendors (all optional; defaults are standard SAP B1 Service Layer names)
  SAP_VENDORS_ENTITY: z.string().default('BusinessPartners'),
  SAP_VENDORS_SELECT: z.string().default('CardCode,CardName,CurrentAccountBalance'),
  SAP_VENDOR_CARD_TYPE: z.string().default('cSupplier'),
  SAP_VENDOR_BALANCE_FIELD: z.string().default('CurrentAccountBalance'),
  SAP_VENDOR_BALANCE_SIGN: z.enum(['auto', 'asis', 'invert']).default('auto'),
  SAP_PURCHASE_INVOICES_ENTITY: z.string().default('PurchaseInvoices'),
  SAP_PURCHASE_INVOICES_SELECT: z.string().default('DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,DocTotal,DocCurrency,Cancelled,PaidToDate'),
  SAP_PURCHASE_INVOICE_DATE_FIELD: z.string().default('DocDate'),
  // Purchase orders (optional; defaults are standard SAP B1 Service Layer names)
  SAP_PURCHASE_ORDERS_ENTITY: z.string().default('PurchaseOrders'),
  SAP_PURCHASE_ORDERS_SELECT: z.string().default('DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,DocTotal,VatSum,DocCurrency,DocumentStatus,Cancelled,Comments'),
  SAP_PURCHASE_ORDER_DATE_FIELD: z.string().default('DocDate'),
  // Open GRPOs (optional): goods receipt POs not yet fully invoiced
  SAP_GRPO_ENTITY: z.string().default('PurchaseDeliveryNotes'),
  SAP_GRPO_SELECT: z.string().default('DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,DocTotal,VatSum,DocCurrency,DocumentStatus,Comments'),
  SAP_GRPO_DUE_DATE_FIELD: z.string().default('DocDueDate'),
  // Email Sync (optional until you want to send email). SMTP account that sends the Customer dashboard.
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.preprocess((v) => (v === '' ? undefined : v), z.coerce.number().int().min(1).max(65535).default(587)),
  SMTP_SECURE: z.preprocess((v) => (v === '' ? undefined : v), z.enum(['auto', 'true', 'false']).default('auto')),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_TLS_REJECT_UNAUTHORIZED: z.enum(['true', 'false']).default('true'),
  MAIL_FROM: z.string().optional(),
  EMAIL_TIMEZONE: z.string().default('Asia/Karachi'),
  EMAIL_DEFAULT_RECIPIENTS: z.string().default(''),
  EMAIL_DEFAULT_TIME: z.string().regex(/^([01]\d|2[0-3]):([0-5]\d)$/).default('11:50'),
  EMAIL_DATA_DIR: z.string().optional(),
  DEV_BEARER_TOKEN: z.string().min(16),
  DEV_USER_ROLE: z.enum(['MANAGEMENT', 'SALES', 'FINANCE', 'INVENTORY']).default('MANAGEMENT'),
});

/**
 * USE_SAMPLE_DATA decides where the data comes from. If it is not set, sample data is used only when no SAP server
 * is configured, so the project runs straight after download and a real setup never falls back to sample data.
 * With sample data, every SAP, token and mail setting is replaced here, so none of them is needed or used.
 */
function withSampleSettings(config: Record<string, unknown>): Record<string, unknown> {
  const filled = Object.fromEntries(Object.entries(config).filter(([, v]) => v !== ''));
  const sample = filled.USE_SAMPLE_DATA ?? (filled.SAP_BASE_URL ? 'false' : 'true');
  if (sample !== 'true') return { ...filled, USE_SAMPLE_DATA: sample };
  const kept = Object.fromEntries(Object.entries(filled).filter(([k]) => !/^(SAP_|SMTP_|MAIL_|DEV_BEARER_TOKEN)/.test(k)));
  return {
    AI_PROVIDER: 'keyword',
    EMAIL_DEFAULT_RECIPIENTS: 'manager@example.com',
    ...kept,
    USE_SAMPLE_DATA: 'true',
    SAP_BASE_URL: 'https://sample.invalid/b1s/v2',
    SAP_COMPANY_DB: 'SAMPLE',
    SAP_USERNAME: 'guest',
    SAP_PASSWORD: 'not-used',
    DEV_BEARER_TOKEN: 'not-used-with-sample-data',
  };
}

export function validateEnv(config: Record<string, unknown>) {
  const parsed = schema.safeParse(withSampleSettings(config));
  if (!parsed.success) {
    throw new Error(`Invalid environment configuration: ${parsed.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  }
  return parsed.data;
}