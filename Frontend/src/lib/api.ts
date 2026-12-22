import axios from 'axios';

/**
 * API client for the NestJS backend.
 *
 * The backend exposes these read-only capabilities: session-status,
 * customers, invoices, customer-summary, inventory balance, in-stock and low-stock items, vendors,
 * vendor purchase invoices (A/P invoices), purchase orders and open GRPOs. Every type below mirrors the backend's actual
 * DTOs/response shapes -- nothing here is invented.
 *
 * Auth: the backend is a development scaffold that accepts one shared
 * bearer token (DEV_BEARER_TOKEN) for every request; there is no
 * per-user username/password/CompanyDB endpoint yet. This client reads
 * that token from VITE_DEV_BEARER_TOKEN and attaches it automatically.
 */

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000/api',
  timeout: 20000,
});

api.interceptors.request.use((config) => {
  const token = import.meta.env.VITE_DEV_BEARER_TOKEN;
  if (token) {
    config.headers.set('Authorization', `Bearer ${token}`);
  }
  return config;
});

export interface PagedResult<T> {
  items: T[];
  pagesRead: number;
  truncated: boolean;
}

export interface SapCustomer {
  CardCode: string;
  CardName: string;
  [key: string]: unknown;
}

export interface SapInvoice {
  DocEntry: number;
  DocNum: number;
  DocDate: string;
  CardCode: string;
  CardName: string;
  DocTotal: number;
  DocCurrency: string;
  Canceled: string | boolean;
  [key: string]: unknown;
}

export interface CustomerSummary {
  basis: string;
  from: string;
  to: string;
  currency: string;
  customers: { customerCode: string; customerName?: string; invoiceCount: number; documentTotal: number }[];
  truncated: boolean;
  pagesRead: number;
}

export interface SapInventoryItem {
  ItemCode: string;
  ItemName: string;
  QuantityOnStock: number;
  [key: string]: unknown;
}

/** In-stock items from GET /api/inventory/in-stock, sorted by QuantityOnStock descending. */
export interface InStockResult extends PagedResult<SapInventoryItem & { MinInventory?: number; InventoryUOM?: string | null }> {
  /** Sum of QuantityOnStock across all in-stock items. */
  totalUnits: number;
  /** Units on hand in each warehouse, largest first. */
  byWarehouse?: { warehouse: string; units: number }[];
}

/**
 * Item at or below its SAP minimum inventory level, from GET /api/inventory/low-stock.
 * One row per warehouse when the minimum is set per warehouse; Warehouse = 'All' when it is set on the item.
 */
export interface SapLowStockItem extends SapInventoryItem {
  Warehouse: string;
  MinInventory: number;
  /** MinInventory minus QuantityOnStock (0 if exactly at the minimum). */
  Shortage: number;
  InventoryUOM?: string | null;
}

/** Vendor-type BusinessPartner from GET /api/vendors. */
export interface SapVendor {
  CardCode: string;
  CardName: string;
  /** Amount owed to the vendor, positive = we owe them (backend normalises SAP's credit sign). null if SAP did not return a balance. */
  OpenBalance: number | null;
  [key: string]: unknown;
}

export interface VendorList extends PagedResult<SapVendor> {
  /** SAP field the balance came from, or null if the balance field was not available. */
  balanceField: string | null;
}

/** A/P invoice (SAP PurchaseInvoices) from GET /api/vendors/purchase-invoices. */
export interface SapPurchaseInvoice {
  DocEntry: number;
  DocNum: number;
  DocDate: string;
  DocDueDate?: string;
  CardCode: string;
  CardName: string;
  DocTotal: number;
  DocCurrency: string;
  Canceled: string | boolean;
  PaidToDate?: number;
  [key: string]: unknown;
}

/** Dashboard status worked out by the backend from DocumentStatus, Cancelled and DocDueDate. */
export type PurchaseOrderStatus = 'Open' | 'Overdue' | 'Closed' | 'Cancelled';

/** Purchase order (SAP PurchaseOrders) from GET /api/purchase/orders. */
export interface SapPurchaseOrder {
  DocEntry: number;
  DocNum: number;
  DocDate: string;
  DocDueDate?: string;
  CardCode: string;
  CardName: string;
  DocTotal: number;
  VatSum?: number;
  DocCurrency: string;
  /** SAP's own status: bost_Open or bost_Close. */
  DocumentStatus?: string;
  Canceled: string | boolean;
  Comments?: string | null;
  Status: PurchaseOrderStatus;
  [key: string]: unknown;
}

/** Open GRPO = goods receipt PO (SAP PurchaseDeliveryNotes) not yet fully invoiced. Overdue = open past its due date. */
export type GrpoStatus = 'Overdue' | 'Not Invoiced';

/** Open GRPO from GET /api/purchase/grpo/open. */
export interface SapGrpo {
  DocEntry: number;
  DocNum: number;
  DocDate: string;
  DocDueDate?: string;
  CardCode: string;
  CardName: string;
  DocTotal: number;
  VatSum?: number;
  DocCurrency: string;
  DocumentStatus?: string;
  Comments?: string | null;
  Status: GrpoStatus;
  /** Days past the due date (0 if not yet due). */
  DaysOverdue: number;
  [key: string]: unknown;
}

/** Production order status: SAP Planned/Released/Closed/Cancelled, with Released split into Released and In Process. */
export type ProductionStatus = 'Planned' | 'Released' | 'In Process' | 'Closed' | 'Cancelled';
export type OpenProductionFlag = 'Completed - Not Closed' | 'Overdue' | 'In Process' | 'Released' | 'Planned';

/** Production order (SAP ProductionOrders) from GET /api/production/orders and /api/production/orders/open. */
export interface SapProductionOrder {
  AbsoluteEntry: number;
  DocumentNumber: number;
  ItemNo: string;
  ProductDescription?: string | null;
  ProductionOrderStatus?: string;
  ProductionOrderType?: string;
  PlannedQuantity: number;
  CompletedQuantity: number;
  RejectedQuantity?: number;
  PostingDate: string;
  StartDate?: string | null;
  DueDate?: string | null;
  ReleaseDate?: string | null;
  ClosingDate?: string | null;
  CustomerCode?: string | null;
  Warehouse?: string | null;
  InventoryUOM?: string | null;
  Remarks?: string | null;
  /** Added by the backend. */
  Status: ProductionStatus;
  UnitCost: number;
  Value: number;
  CompletedValue: number;
  OpenQuantity: number;
  /** Only on /production/orders/open. */
  OpenFlag?: OpenProductionFlag;
  DaysOverdue?: number;
}

export interface HealthStatus {
  status: string;
  /** true when the backend serves built-in sample data instead of SAP. */
  sampleData?: boolean;
  sapSession: { authenticated: boolean };
  timestamp: string;
}

/** One earlier turn of an AI Assistant chat. */
export interface AiHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Response of POST /api/ai/chat. `reply` is the same text as `answer`. */
export interface AiChatResponse {
  answer: string;
  reply: string;
  toolsUsed: string[];
  responseId?: string;
}

/** Email Sync (GET /api/email/status etc.): Customer dashboard emailed on a daily schedule. */
export type EmailReportPeriod = 'ytd' | 'mtd' | 'last30' | 'today';

export interface EmailSettings {
  enabled: boolean;
  time: string;
  days: number[];
  recipients: string[];
  period: EmailReportPeriod;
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

export interface EmailStatus {
  smtpConfigured: boolean;
  smtpHost: string | null;
  sender: string | null;
  settings: EmailSettings;
  nextRun: string | null;
  sentToday: boolean;
  sending: boolean;
  serverTime: { date: string; hhmm: string; day: number };
  log: EmailLogEntry[];
}

export const backendApi = {
  health: () => api.get<HealthStatus>('/health').then((r) => r.data),

  sapSessionStatus: () => api.get<{ authenticated: boolean }>('/sap/session-status').then((r) => r.data),

  customers: (top = 100) =>
    api.get<PagedResult<SapCustomer>>('/sales/customers', { params: { top } }).then((r) => r.data),

  invoices: (from: string, to: string, top = 100) =>
    api.get<PagedResult<SapInvoice>>('/sales/invoices', { params: { from, to, top } }).then((r) => r.data),

  customerSummary: (from: string, to: string) =>
    api.get<CustomerSummary>('/sales/customer-summary', { params: { from, to } }).then((r) => r.data),

  inventoryBalance: (top = 100) =>
    api.get<PagedResult<SapInventoryItem>>('/inventory/balance', { params: { top } }).then((r) => r.data),

  inventoryInStock: (top = 5000) =>
    api.get<InStockResult>('/inventory/in-stock', { params: { top }, timeout: 60000 }).then((r) => r.data),

  inventoryLowStock: (top = 5000) =>
    api.get<PagedResult<SapLowStockItem>>('/inventory/low-stock', { params: { top }, timeout: 60000 }).then((r) => r.data),

  vendors: (top = 100) =>
    api.get<VendorList>('/vendors', { params: { top }, timeout: 60000 }).then((r) => r.data),

  purchaseInvoices: (from: string, to: string, top = 100) =>
    api
      .get<PagedResult<SapPurchaseInvoice>>('/vendors/purchase-invoices', { params: { from, to, top }, timeout: 60000 })
      .then((r) => r.data),

  purchaseOrders: (from: string, to: string, top = 100) =>
    api
      .get<PagedResult<SapPurchaseOrder>>('/purchase/orders', { params: { from, to, top }, timeout: 60000 })
      .then((r) => r.data),

  openGrpos: (top = 5000) =>
    api.get<PagedResult<SapGrpo>>('/purchase/grpo/open', { params: { top }, timeout: 60000 }).then((r) => r.data),

  productionOrders: (from: string, to: string, top = 5000) =>
    api
      .get<PagedResult<SapProductionOrder>>('/production/orders', { params: { from, to, top }, timeout: 120000 })
      .then((r) => r.data),

  openProductionOrders: (top = 5000) =>
    api.get<PagedResult<SapProductionOrder>>('/production/orders/open', { params: { top }, timeout: 120000 }).then((r) => r.data),

  /** AI Assistant: send the new question plus earlier turns of the chat (oldest first). Can take a few minutes with a local model. */
  aiChat: (message: string, history: AiHistoryMessage[] = []) =>
    api.post<AiChatResponse>('/ai/chat', { message, history }, { timeout: 300000 }).then((r) => r.data),
  emailStatus: () => api.get<EmailStatus>('/email/status').then((r) => r.data),

  emailSaveSettings: (settings: Partial<EmailSettings>) =>
    api.put<EmailSettings>('/email/settings', settings).then((r) => r.data),

  emailPreview: () =>
    api
      .get<{ subject: string; html: string }>('/email/preview', { timeout: 120000 })
      .then((r) => r.data),

  emailVerify: () => api.post<{ ok: boolean; message: string }>('/email/verify', {}, { timeout: 60000 }).then((r) => r.data),

  emailSendNow: (recipients?: string[]) =>
    api
      .post<{ ok: boolean; to: string[]; subject: string; at: string }>('/email/send-now', recipients ? { recipients } : {}, { timeout: 180000 })
      .then((r) => r.data),
};
