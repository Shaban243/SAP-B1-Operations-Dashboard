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
 
export type BalanceSign = 'auto' | 'asis' | 'invert';
 
/**
 * SAP B1 stores a supplier's balance as a credit, so CurrentAccountBalance usually comes back
 * negative for money we owe. "auto" flips the sign when most non-zero balances are negative,
 * so the dashboard always shows "amount owed to the vendor" as a positive number.
 */
export function normaliseVendorBalances(raw: (number | null)[], mode: BalanceSign): (number | null)[] {
  let invert = mode === 'invert';
  if (mode === 'auto') {
    let neg = 0, pos = 0;
    for (const v of raw) {
      if (v === null || v === 0) continue;
      if (v < 0) neg++; else pos++;
    }
    invert = neg > pos;
  }
  return raw.map((v) => (v === null ? null : invert ? -v : v));
}
 
function toNumber(raw: unknown): number | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}
 
@Injectable()
export class VendorsService {
  private readonly log = new Logger(VendorsService.name);
  constructor(private readonly sap: SapClientService, private readonly config: ConfigService) {}
 
  private cfg(key: string, fallback: string): string {
    const v = this.config.get<string>(key);
    return v && String(v).trim() ? String(v).trim() : fallback;
  }
 
  /** Vendor-type BusinessPartners (CardType eq 'cSupplier'), read-only. */
  async vendors(top = 100) {
    const entity = this.cfg('SAP_VENDORS_ENTITY', 'BusinessPartners');
    const select = safeSelect(this.cfg('SAP_VENDORS_SELECT', 'CardCode,CardName,CurrentAccountBalance'));
    const cardType = this.cfg('SAP_VENDOR_CARD_TYPE', 'cSupplier');
    if (!/^[A-Za-z]+$/.test(cardType)) throw new Error('Invalid SAP_VENDOR_CARD_TYPE.');
    const balanceField = safeField(this.cfg('SAP_VENDOR_BALANCE_FIELD', 'CurrentAccountBalance'), 'SAP_VENDOR_BALANCE_FIELD');
    const signMode = this.cfg('SAP_VENDOR_BALANCE_SIGN', 'auto').toLowerCase() as BalanceSign;
    const filter = `CardType eq '${cardType}'`;
 
    let result;
    let balanceAvailable = select.split(',').includes(balanceField);
    try {
      result = await this.sap.getPaged<Record<string, unknown>>(entity, { '$select': select, '$filter': filter, '$top': top });
    } catch (e) {
      // Usually an unknown field name in SAP_VENDORS_SELECT. Retry with the two fields every SAP has,
      // so the vendor list still loads; the dashboard then works out balances from purchase invoices.
      this.log.warn(`Vendor $select rejected, retrying with CardCode,CardName only: ${(e as Error).message}`);
      result = await this.sap.getPaged<Record<string, unknown>>(entity, { '$select': 'CardCode,CardName', '$filter': filter, '$top': top });
      balanceAvailable = false;
    }
 
    const balances = normaliseVendorBalances(
      result.items.map((r) => (balanceAvailable ? toNumber(r[balanceField]) : null)),
      ['auto', 'asis', 'invert'].includes(signMode) ? signMode : 'auto',
    );
    result.items.forEach((r, i) => { r.OpenBalance = balances[i]; });
    return { ...result, balanceField: balanceAvailable ? balanceField : null };
  }
 
  /** A/P invoices (PurchaseInvoices) in a date range, newest first. */
  async purchaseInvoices(from: string, to: string, top = 100) {
    const start = isoDate(from), end = isoDate(to);
    if (start > end) throw new Error('from must be on or before to.');
    const entity = this.cfg('SAP_PURCHASE_INVOICES_ENTITY', 'PurchaseInvoices');
    const select = safeSelect(fixSelect(this.cfg(
      'SAP_PURCHASE_INVOICES_SELECT',
      'DocEntry,DocNum,DocDate,DocDueDate,CardCode,CardName,DocTotal,DocCurrency,Cancelled,PaidToDate',
    )));
    const dateField = safeField(this.cfg('SAP_PURCHASE_INVOICE_DATE_FIELD', 'DocDate'), 'SAP_PURCHASE_INVOICE_DATE_FIELD');
    // Service Layer v2 (OData v4) wants bare dates; v1 (OData v3) wants them quoted.
    const lit = (d: string) => (this.sap.serviceLayerVersion === 1 ? `'${d}'` : d);
    const result = await this.sap.getPaged<Record<string, unknown>>(entity, {
      '$select': select,
      '$filter': `${dateField} ge ${lit(start)} and ${dateField} le ${lit(end)}`,
      '$orderby': `${dateField} desc`,
      '$top': top,
    });
    for (const row of result.items) {
      if (row.Canceled === undefined && row.Cancelled !== undefined) row.Canceled = row.Cancelled;
    }
    return result;
  }
}
 