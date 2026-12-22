import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SapClientService } from '../sap/sap-client.service';
import { safeSelect, isoDate } from '../sap/odata.util';
 
/**
 * SAP Service Layer names the cancel flag "Cancelled" (double L) on documents.
 * Older configs used "Canceled", which SAP rejects in $select. Accept both.
 */
function fixCancelledField(field: string): string {
  return field === 'Canceled' ? 'Cancelled' : field;
}
 
function fixSelect(select: string): string {
  return select
    .split(',')
    .map((f) => fixCancelledField(f.trim()))
    .join(',');
}
 
function isCancelled(raw: unknown): boolean {
  if (raw === true) return true;
  const v = String(raw ?? '').trim().toLowerCase();
  return v === 'tyes' || v === 'yes' || v === 'y' || v === 'true';
}
 
@Injectable()
export class SalesService {
  private readonly log = new Logger(SalesService.name);
  constructor(private readonly sap: SapClientService, private readonly config: ConfigService) {}
 
  async customers(top = 100) {
    const entity = this.config.getOrThrow<string>('SAP_CUSTOMERS_ENTITY');
    const select = safeSelect(this.config.getOrThrow<string>('SAP_CUSTOMERS_SELECT'));
    // BusinessPartners also holds vendors and leads; ask for customers only, and fall
    // back to the unfiltered list if this SAP version rejects the filter.
    try {
      return await this.sap.getPaged<Record<string, unknown>>(entity, {
        '$select': select,
        '$filter': "CardType eq 'cCustomer'",
        '$top': top,
      });
    } catch (e) {
      this.log.warn(`Customer filter rejected, loading all business partners instead: ${(e as Error).message}`);
      return this.sap.getPaged<Record<string, unknown>>(entity, { '$select': select, '$top': top });
    }
  }
 
  async invoices(from: string, to: string, top = 100) {
    const start = isoDate(from), end = isoDate(to);
    if (start > end) throw new Error('from must be on or before to.');
    const entity = this.config.getOrThrow<string>('SAP_INVOICES_ENTITY');
    const select = safeSelect(fixSelect(this.config.getOrThrow<string>('SAP_INVOICES_SELECT')));
    const dateField = this.config.getOrThrow<string>('SAP_INVOICE_DATE_FIELD');
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(dateField)) throw new Error('Invalid configured date field.');
    // Service Layer v2 (OData v4) wants bare date literals: DocDate ge 2026-01-01.
    // Service Layer v1 (OData v3) wants them quoted: DocDate ge '2026-01-01'.
    const lit = (d: string) => (this.sap.serviceLayerVersion === 1 ? `'${d}'` : d);
    const filter = `${dateField} ge ${lit(start)} and ${dateField} le ${lit(end)}`;
    const result = await this.sap.getPaged<Record<string, unknown>>(entity, {
      '$select': select,
      '$filter': filter,
      '$orderby': `${dateField} desc`,
      '$top': top,
    });
    // Keep the old "Canceled" key too, for any client that still reads it.
    for (const row of result.items) {
      if (row.Canceled === undefined && row.Cancelled !== undefined) row.Canceled = row.Cancelled;
    }
    return result;
  }
 
  async customerSummary(from: string, to: string) {
    const result = await this.invoices(from, to, 5000);
    const customerField = this.config.getOrThrow<string>('SAP_INVOICE_CUSTOMER_FIELD');
    const totalField = this.config.getOrThrow<string>('SAP_INVOICE_TOTAL_FIELD');
    const canceledField = fixCancelledField(this.config.getOrThrow<string>('SAP_INVOICE_CANCELED_FIELD'));
    const groups = new Map<string, { customerCode: string; customerName?: string; invoiceCount: number; documentTotal: number }>();
    for (const row of result.items) {
      if (isCancelled(row[canceledField])) continue;
      const code = String(row[customerField] ?? 'UNKNOWN');
      const amount = Number(row[totalField]);
      if (!Number.isFinite(amount)) continue;
      const current = groups.get(code) ?? { customerCode: code, ...(row.CardName ? { customerName: String(row.CardName) } : {}), invoiceCount: 0, documentTotal: 0 };
      current.invoiceCount++;
      current.documentTotal += amount;
      groups.set(code, current);
    }
    return { basis: 'non-cancelled invoice document totals; not a certified revenue/AR report', from, to,
      currency: 'not consolidated; source document currencies may differ', customers: [...groups.values()],
      truncated: result.truncated, pagesRead: result.pagesRead };
  }
}
 