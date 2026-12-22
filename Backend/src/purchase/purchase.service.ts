import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SapClientService } from '../sap/sap-client.service';
import { isoDate, safeSelect } from '../sap/odata.util';
 
/** SAP spells the cancel flag "Cancelled"; older configs used "Canceled", which SAP rejects. */
function fixSelect(select: string): string {
  return select
    .split(',')
    .map((f) => (f.trim() === 'Canceled' ? 'Cancelled' : f.trim()))
    .join(',');
}
 
function safeField(name: string, envKey: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Invalid field name in ${envKey}.`);
  return name;
}
 
/** Fields every SAP B1 PurchaseOrders document has; used if the configured $select is rejected. */
const MINIMAL_SELECT = 'DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,DocTotal,DocCurrency,DocumentStatus,Cancelled';
 
export type PoStatus = 'Open' | 'Overdue' | 'Closed' | 'Cancelled';
 
function isYes(raw: unknown): boolean {
  if (typeof raw === 'boolean') return raw;
  const v = String(raw ?? '').trim().toLowerCase();
  return v === 'tyes' || v === 'yes' || v === 'y' || v === 'true';
}
 
/**
 * Dashboard status of a purchase order:
 *  - Cancelled: Cancelled = tYES
 *  - Closed:    DocumentStatus = bost_Close (fully received / manually closed)
 *  - Overdue:   still open and the delivery date (DocDueDate) is before today
 *  - Open:      everything else
 */
export function purchaseOrderStatus(row: Record<string, unknown>, today: string): PoStatus {
  if (isYes(row.Cancelled ?? row.Canceled)) return 'Cancelled';
  const docStatus = String(row.DocumentStatus ?? '').toLowerCase();
  if (docStatus.includes('close')) return 'Closed';
  const due = String(row.DocDueDate ?? '').slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(due) && due < today) return 'Overdue';
  return 'Open';
}
 
/** Fields every SAP B1 PurchaseDeliveryNotes (GRPO) document has; used if the configured $select is rejected. */
const GRPO_MINIMAL_SELECT = 'DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,DocTotal,DocCurrency,DocumentStatus';
 
export type GrpoStatus = 'Overdue' | 'Not Invoiced';
 
/** Whole days from dueDate (YYYY-MM-DD) to today; positive = overdue, null if no valid date. */
export function daysOverdue(dueDate: unknown, today: string): number | null {
  const due = String(dueDate ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return null;
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000);
}
 
@Injectable()
export class PurchaseService {
  private readonly log = new Logger(PurchaseService.name);
  constructor(private readonly sap: SapClientService, private readonly config: ConfigService) {}
 
  private cfg(key: string, fallback: string): string {
    const v = this.config.get<string>(key);
    return v && String(v).trim() ? String(v).trim() : fallback;
  }
 
  /** Purchase orders (SAP PurchaseOrders, object 22) in a date range, newest first. */
  async purchaseOrders(from: string, to: string, top = 100) {
    const start = isoDate(from), end = isoDate(to);
    if (start > end) throw new Error('from must be on or before to.');
    const entity = this.cfg('SAP_PURCHASE_ORDERS_ENTITY', 'PurchaseOrders');
    const select = safeSelect(fixSelect(this.cfg(
      'SAP_PURCHASE_ORDERS_SELECT',
      'DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,DocTotal,VatSum,DocCurrency,DocumentStatus,Cancelled,Comments',
    )));
    const dateField = safeField(this.cfg('SAP_PURCHASE_ORDER_DATE_FIELD', 'DocDate'), 'SAP_PURCHASE_ORDER_DATE_FIELD');
    // Service Layer v2 (OData v4) wants bare dates; v1 (OData v3) wants them quoted.
    const lit = (d: string) => (this.sap.serviceLayerVersion === 1 ? `'${d}'` : d);
    const params = (sel: string) => ({
      '$select': sel,
      '$filter': `${dateField} ge ${lit(start)} and ${dateField} le ${lit(end)}`,
      '$orderby': `${dateField} desc`,
      '$top': top,
    });
 
    let result;
    try {
      result = await this.sap.getPaged<Record<string, unknown>>(entity, params(select));
    } catch (e) {
      if (select === MINIMAL_SELECT) throw e;
      // Usually an unknown field in SAP_PURCHASE_ORDERS_SELECT. Retry with the standard fields so the page still loads.
      this.log.warn(`PurchaseOrders $select rejected, retrying with standard fields: ${(e as Error).message}`);
      result = await this.sap.getPaged<Record<string, unknown>>(entity, params(MINIMAL_SELECT));
    }
 
    const today = new Date().toISOString().slice(0, 10);
    for (const row of result.items) {
      if (row.Canceled === undefined && row.Cancelled !== undefined) row.Canceled = row.Cancelled;
      row.Status = purchaseOrderStatus(row, today);
    }
    return result;
  }
 
  /**
   * Open GRPOs (SAP PurchaseDeliveryNotes, object 20): goods received but not yet fully copied to an
   * A/P invoice. SAP closes a GRPO (DocumentStatus bost_Close) once it is fully invoiced or closed by hand,
   * so "open" = not invoiced. A GRPO is Overdue when it is still open after its due date (DocDueDate).
   * Not limited to a date range: every open GRPO is outstanding, however old it is.
   */
  async openGrpos(top = 5000) {
    const entity = this.cfg('SAP_GRPO_ENTITY', 'PurchaseDeliveryNotes');
    const select = safeSelect(this.cfg(
      'SAP_GRPO_SELECT',
      'DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,DocTotal,VatSum,DocCurrency,DocumentStatus,Comments',
    ));
    const dueField = safeField(this.cfg('SAP_GRPO_DUE_DATE_FIELD', 'DocDueDate'), 'SAP_GRPO_DUE_DATE_FIELD');
    const params = (sel: string) => ({
      '$select': sel,
      '$filter': `DocumentStatus eq 'bost_Open' and Cancelled eq 'tNO'`,
      '$orderby': `${dueField} asc`,
      '$top': top,
    });
 
    let result;
    try {
      result = await this.sap.getPaged<Record<string, unknown>>(entity, params(select));
    } catch (e) {
      if (select === GRPO_MINIMAL_SELECT) throw e;
      this.log.warn(`PurchaseDeliveryNotes $select rejected, retrying with standard fields: ${(e as Error).message}`);
      result = await this.sap.getPaged<Record<string, unknown>>(entity, params(GRPO_MINIMAL_SELECT));
    }
 
    const today = new Date().toISOString().slice(0, 10);
    for (const row of result.items) {
      const days = daysOverdue(row[dueField], today);
      row.DaysOverdue = days !== null && days > 0 ? days : 0;
      row.Status = (days !== null && days > 0 ? 'Overdue' : 'Not Invoiced') as GrpoStatus;
    }
    return result;
  }
}
 