import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { SapClientService } from '../sap/sap-client.service';
import { isoDate, quoteODataString, safeSelect } from '../sap/odata.util';

/**
 * Read-only SAP lookups used by the AI Assistant: find any marketing document
 * (sales order, purchase order, invoice, GRPO, ...) by number, partner, date or status,
 * open one document with its lines, and search business partners and items.
 *
 * Every entity name below is a fixed allowlist. The model only picks a key from it;
 * user text only ever reaches SAP through quoteODataString / isoDate / integer checks.
 */
export const DOC_TYPES = {
  sales_quotation: { entity: 'Quotations', label: 'Sales Quotation', area: 'sales' },
  sales_order: { entity: 'Orders', label: 'Sales Order', area: 'sales' },
  delivery: { entity: 'DeliveryNotes', label: 'Delivery', area: 'sales' },
  sales_invoice: { entity: 'Invoices', label: 'A/R Invoice', area: 'sales' },
  sales_credit_note: { entity: 'CreditNotes', label: 'A/R Credit Memo', area: 'sales' },
  purchase_order: { entity: 'PurchaseOrders', label: 'Purchase Order', area: 'purchase' },
  grpo: { entity: 'PurchaseDeliveryNotes', label: 'Goods Receipt PO (GRPO)', area: 'purchase' },
  purchase_invoice: { entity: 'PurchaseInvoices', label: 'A/P Invoice', area: 'purchase' },
} as const;

export type DocType = keyof typeof DOC_TYPES;
export type DocStatusFilter = 'open' | 'closed' | 'cancelled' | 'overdue' | 'any';

const HEADER_SELECT = 'DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,NumAtCard,DocTotal,VatSum,DocCurrency,DocumentStatus,Cancelled,Comments';
const HEADER_MINIMAL = 'DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,DocTotal,DocCurrency,DocumentStatus,Cancelled';

const HEADER_FIELDS = [
  'DocEntry', 'DocNum', 'DocDate', 'DocDueDate', 'TaxDate', 'CardCode', 'CardName', 'NumAtCard', 'DocTotal', 'VatSum',
  'DiscountPercent', 'TotalDiscount', 'PaidToDate', 'DocCurrency', 'DocRate', 'DocumentStatus', 'Cancelled', 'Comments',
  'JournalMemo', 'SalesPersonCode', 'Address', 'Address2', 'PaymentGroupCode', 'Series', 'Reference1', 'Reference2',
];
const LINE_FIELDS = [
  'LineNum', 'ItemCode', 'ItemDescription', 'Quantity', 'RemainingOpenQuantity', 'OpenAmount', 'UnitPrice', 'Price',
  'Currency', 'DiscountPercent', 'LineTotal', 'TaxCode', 'WarehouseCode', 'ShipDate', 'LineStatus', 'UoMCode',
  'BaseType', 'BaseEntry', 'BaseLine', 'FreeText',
];

function isYes(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  const v = String(raw ?? '').trim().toLowerCase();
  return v === 'tyes' || v === 'yes' || v === 'y' || v === 'true';
}

function pick(row: Record<string, unknown>, fields: string[]) {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = row[f];
    if (v !== undefined && v !== null && v !== '') out[f] = v;
  }
  return out;
}

/** Open / Overdue / Closed / Cancelled, same rules as the Purchase tab. */
export function documentStatus(row: Record<string, unknown>, today: string): string {
  if (isYes(row.Cancelled)) return 'Cancelled';
  if (String(row.DocumentStatus ?? '').toLowerCase().includes('close')) return 'Closed';
  const due = String(row.DocDueDate ?? '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(due) && due < today) return 'Overdue';
  return 'Open';
}

function clampTop(top: unknown, max: number, fallback: number): number {
  const n = Number(top);
  if (!Number.isInteger(n) || n < 1) return fallback;
  return Math.min(n, max);
}

@Injectable()
export class SapSearchService {
  private readonly log = new Logger(SapSearchService.name);
  constructor(private readonly sap: SapClientService) {}

  private get v1() { return this.sap.serviceLayerVersion === 1; }
  private dateLit(d: string) { return this.v1 ? `'${d}'` : d; }
  /** "field contains text": OData v4 contains(), OData v3 substringof(). */
  private contains(field: string, text: string) {
    const q = quoteODataString(text);
    return this.v1 ? `substringof(${q},${field})` : `contains(${field},${q})`;
  }

  private docType(type: string) {
    const def = (DOC_TYPES as Record<string, (typeof DOC_TYPES)[DocType]>)[type];
    if (!def) throw new BadRequestException(`Unknown document type: ${String(type).slice(0, 40)}`);
    return def;
  }

  /** Partner text matches the code exactly, or is contained in the name (tries the text as typed and in upper case). */
  private partnerFilter(partner: string) {
    const t = partner.trim();
    const variants = Array.from(new Set([t, t.toUpperCase()]));
    const parts = [`CardCode eq ${quoteODataString(t)}`, ...variants.map((v) => this.contains('CardName', v))];
    if (t.toUpperCase() !== t) parts.push(`CardCode eq ${quoteODataString(t.toUpperCase())}`);
    return `(${parts.join(' or ')})`;
  }

  async searchDocuments(args: {
    docType: string; docNum?: number | null; partner?: string | null; from?: string | null; to?: string | null;
    status?: DocStatusFilter | null; top?: number | null;
  }) {
    const def = this.docType(args.docType);
    const top = clampTop(args.top, 50, 20);
    const filters: string[] = [];
    if (args.docNum !== undefined && args.docNum !== null) {
      if (!Number.isInteger(args.docNum) || args.docNum < 1) throw new BadRequestException('docNum must be a positive whole number.');
      filters.push(`DocNum eq ${args.docNum}`);
    }
    if (args.partner && args.partner.trim()) filters.push(this.partnerFilter(args.partner));
    if (args.from) filters.push(`DocDate ge ${this.dateLit(isoDate(args.from))}`);
    if (args.to) filters.push(`DocDate le ${this.dateLit(isoDate(args.to))}`);
    const today = new Date().toISOString().slice(0, 10);
    switch (args.status ?? 'any') {
      case 'open': filters.push(`DocumentStatus eq 'bost_Open' and Cancelled eq 'tNO'`); break;
      case 'overdue': filters.push(`DocumentStatus eq 'bost_Open' and Cancelled eq 'tNO' and DocDueDate lt ${this.dateLit(today)}`); break;
      case 'closed': filters.push(`DocumentStatus eq 'bost_Close' and Cancelled eq 'tNO'`); break;
      case 'cancelled': filters.push(`Cancelled eq 'tYES'`); break;
      default: break;
    }
    const params = (select: string): Record<string, string | number> => ({
      '$select': safeSelect(select),
      ...(filters.length ? { '$filter': filters.join(' and ') } : {}),
      '$orderby': 'DocDate desc,DocNum desc',
      '$top': top,
    });
    let result;
    try {
      result = await this.sap.getPaged<Record<string, unknown>>(def.entity, params(HEADER_SELECT));
    } catch (e) {
      this.log.warn(`${def.entity} search with full $select failed, retrying minimal: ${(e as Error).message}`);
      result = await this.sap.getPaged<Record<string, unknown>>(def.entity, params(HEADER_MINIMAL));
    }
    const rows = result.items.slice(0, top).map((r) => ({ ...pick(r, HEADER_FIELDS), Status: documentStatus(r, today) }));
    return {
      documentType: def.label, sapEntity: def.entity, filtersUsed: filters, count: rows.length,
      moreAvailable: result.items.length > top || result.truncated, documents: rows,
    };
  }

  /** One document (by DocNum) with header and lines. Returns all matches if several series share the number. */
  async getDocument(docTypeKey: string, docNum: number) {
    const def = this.docType(docTypeKey);
    if (!Number.isInteger(docNum) || docNum < 1) throw new BadRequestException('docNum must be a positive whole number.');
    // No $select: a single document is small, and this returns DocumentLines with whatever fields this SAP version has.
    const page = await this.sap.get<{ value?: Record<string, unknown>[] }>(`/${def.entity}`, {
      '$filter': `DocNum eq ${docNum}`, '$top': 5,
    });
    const today = new Date().toISOString().slice(0, 10);
    const docs = (page.value ?? []).map((d) => {
      const lines = Array.isArray(d.DocumentLines) ? (d.DocumentLines as Record<string, unknown>[]) : [];
      return {
        ...pick(d, HEADER_FIELDS),
        Status: documentStatus(d, today),
        LineCount: lines.length,
        Lines: lines.slice(0, 60).map((l) => pick(l, LINE_FIELDS)),
        ...(lines.length > 60 ? { LinesTruncated: true } : {}),
      };
    });
    return { documentType: def.label, sapEntity: def.entity, found: docs.length, documents: docs };
  }

  /** Customers / vendors by code or name. */
  async findBusinessPartners(query: string, type: 'customer' | 'vendor' | 'any', top = 20) {
    const q = String(query ?? '').trim();
    if (!q) throw new BadRequestException('query is required.');
    const filters = [this.partnerFilter(q)];
    if (type === 'customer') filters.push(`CardType eq 'cCustomer'`);
    if (type === 'vendor') filters.push(`CardType eq 'cSupplier'`);
    const t = clampTop(top, 50, 20);
    const run = (select: string) => this.sap.getPaged<Record<string, unknown>>('BusinessPartners', {
      '$select': safeSelect(select), '$filter': filters.join(' and '), '$orderby': 'CardName asc', '$top': t,
    });
    let result;
    try {
      result = await run('CardCode,CardName,CardType,CurrentAccountBalance,Phone1,EmailAddress,City,Country,Currency,Frozen');
    } catch (e) {
      this.log.warn(`BusinessPartners search with full $select failed, retrying minimal: ${(e as Error).message}`);
      result = await run('CardCode,CardName,CardType');
    }
    const partners = result.items.slice(0, t).map((p) => {
      const out = pick(p, ['CardCode', 'CardName', 'CardType', 'CurrentAccountBalance', 'Phone1', 'EmailAddress', 'City', 'Country', 'Currency', 'Frozen']);
      if (p.CardType === 'cSupplier' && typeof p.CurrentAccountBalance === 'number') {
        out.BalanceNote = 'SAP stores supplier balances as credits; a negative value usually means we owe this vendor.';
      }
      return out;
    });
    return { count: partners.length, partners };
  }

  /** Items by code or name, with stock on hand per warehouse and quantities on order. */
  async findItems(query: string, top = 20) {
    const q = String(query ?? '').trim();
    if (!q) throw new BadRequestException('query is required.');
    const variants = Array.from(new Set([q, q.toUpperCase()]));
    const filter = `(${[`ItemCode eq ${quoteODataString(q)}`, ...variants.flatMap((v) => [this.contains('ItemCode', v), this.contains('ItemName', v)])].join(' or ')})`;
    const t = clampTop(top, 30, 15);
    const run = (select: string) => this.sap.getPaged<Record<string, unknown>>('Items', {
      '$select': safeSelect(select), '$filter': filter, '$orderby': 'ItemCode asc', '$top': t,
    });
    let result;
    try {
      result = await run('ItemCode,ItemName,ItemsGroupCode,InventoryUOM,QuantityOnStock,QuantityOrderedFromVendors,QuantityOrderedByCustomers,MinInventory,ItemWarehouseInfoCollection');
    } catch (e) {
      this.log.warn(`Items search with full $select failed, retrying minimal: ${(e as Error).message}`);
      result = await run('ItemCode,ItemName,QuantityOnStock');
    }
    const items = result.items.slice(0, t).map((i) => {
      const wh = Array.isArray(i.ItemWarehouseInfoCollection) ? (i.ItemWarehouseInfoCollection as Record<string, unknown>[]) : [];
      const warehouses = wh
        .map((w) => ({
          WarehouseCode: w.WarehouseCode, InStock: Number(w.InStock) || 0, Committed: Number(w.Committed) || 0,
          Ordered: Number(w.Ordered) || 0, MinimalStock: Number(w.MinimalStock) || 0,
        }))
        .filter((w) => w.InStock || w.Committed || w.Ordered || w.MinimalStock);
      return {
        ...pick(i, ['ItemCode', 'ItemName', 'ItemsGroupCode', 'InventoryUOM', 'QuantityOrderedFromVendors', 'QuantityOrderedByCustomers', 'MinInventory']),
        QuantityOnStock: wh.length ? wh.reduce((s, w) => s + (Number(w.InStock) || 0), 0) : Number(i.QuantityOnStock) || 0,
        Warehouses: warehouses,
      };
    });
    return { count: items.length, items };
  }
}
