import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SapClientService } from '../sap/sap-client.service';
import { isoDate, quoteODataString, safeSelect } from '../sap/odata.util';

/**
 * Production orders (SAP B1 Service Layer entity "ProductionOrders", table OWOR).
 *
 * SAP keeps four statuses: boposPlanned, boposReleased, boposClosed, boposCancelled.
 * The dashboard splits Released into "Released" (nothing reported yet) and "In Process"
 * (some quantity already reported as completed or rejected).
 *
 * Production orders carry no money amount, so the order value is
 * PlannedQuantity x the item's cost from SAP Items (AvgStdPrice by default).
 */

export type ProductionStatus = 'Planned' | 'Released' | 'In Process' | 'Closed' | 'Cancelled';
export type OpenProductionFlag = 'Completed - Not Closed' | 'Overdue' | 'In Process' | 'Released' | 'Planned';

const DEFAULT_SELECT =
  'AbsoluteEntry,DocumentNumber,ItemNo,ProductDescription,ProductionOrderStatus,ProductionOrderType,' +
  'PlannedQuantity,CompletedQuantity,RejectedQuantity,PostingDate,StartDate,DueDate,ReleaseDate,ClosingDate,' +
  'CustomerCode,Warehouse,InventoryUOM,Remarks';

/** Fields every ProductionOrders document has; used if the configured $select is rejected. */
const MINIMAL_SELECT =
  'AbsoluteEntry,DocumentNumber,ItemNo,ProductionOrderStatus,PlannedQuantity,CompletedQuantity,PostingDate,DueDate';

function safeField(name: string, envKey: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Invalid field name in ${envKey}.`);
  return name;
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Dashboard status of a production order. */
export function productionStatus(row: Record<string, unknown>): ProductionStatus {
  const s = String(row.ProductionOrderStatus ?? '').toLowerCase();
  if (s.includes('cancel')) return 'Cancelled';
  if (s.includes('close')) return 'Closed';
  if (s.includes('plan')) return 'Planned';
  // Released: "In Process" once anything has been reported against it.
  return num(row.CompletedQuantity) > 0 || num(row.RejectedQuantity) > 0 ? 'In Process' : 'Released';
}

/** Whole days from dueDate (YYYY-MM-DD) to today; positive = overdue, null if no valid date. */
export function daysLate(dueDate: unknown, today: string): number | null {
  const due = String(dueDate ?? '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(due)) return null;
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 86_400_000);
}

/** Flag shown in the "Open production orders" list (orders SAP has not closed or cancelled). */
export function openFlag(row: Record<string, unknown>, today: string): OpenProductionFlag {
  const status = productionStatus(row);
  const planned = num(row.PlannedQuantity);
  if (planned > 0 && num(row.CompletedQuantity) >= planned) return 'Completed - Not Closed';
  const late = daysLate(row.DueDate, today);
  if (late !== null && late > 0) return 'Overdue';
  return status === 'Planned' ? 'Planned' : status === 'In Process' ? 'In Process' : 'Released';
}

/** SAP B1 refuses an object the Service Layer user has no authorization for: code -3000, HTTP 403, "not permitted". */
export function isSapPermissionError(e: unknown): boolean {
  const msg = String((e as any)?.message ?? (e as any)?.response?.message ?? e ?? '');
  return /not permitted|\(SAP code -3000\)|\[HTTP 403\]/i.test(msg);
}

interface ItemInfo { name?: string; cost: number }

@Injectable()
export class ProductionService {
  private readonly log = new Logger(ProductionService.name);
  private readonly itemCache = new Map<string, { info: ItemInfo; at: number }>();
  private static readonly ITEM_TTL_MS = 10 * 60 * 1000;

  constructor(private readonly sap: SapClientService, private readonly config: ConfigService) {}

  private cfg(key: string, fallback: string): string {
    const v = this.config.get<string>(key);
    return v && String(v).trim() ? String(v).trim() : fallback;
  }

  private get entity() { return this.cfg('SAP_PRODUCTION_ORDERS_ENTITY', 'ProductionOrders'); }
  private get select() { return safeSelect(this.cfg('SAP_PRODUCTION_ORDERS_SELECT', DEFAULT_SELECT)); }

  /** Clear message when the SAP user has no Production Order authorization; retrying cannot help. */
  private permissionError() {
    const user = this.config.get<string>('SAP_USERNAME') || 'the SAP_USERNAME user';
    const msg =
      `SAP user '${user}' is not permitted to read Production Orders (SAP code -3000) [HTTP 403]. ` +
      `The backend signs in to SAP as SAP_USERNAME='${user}' from Backend\\.env, not as the name typed on the dashboard login screen. ` +
      `Fix: in Backend\\.env set SAP_USERNAME and SAP_PASSWORD to a SAP user that can read Production Orders (for example manager), ` +
      `then restart the backend. Or have your SAP admin give '${user}' Production > Production Order authorization in ` +
      `Administration > System Initialization > Authorizations > General Authorizations, with a license type that includes Production.`;
    this.log.error(msg);
    return new BadGatewayException(msg);
  }

  /** Reads ProductionOrders; if SAP rejects the configured $select, retries with the standard fields. */
  private async read(params: (sel: string) => Record<string, string | number>) {
    const select = this.select;
    try {
      return await this.sap.getPaged<Record<string, unknown>>(this.entity, params(select));
    } catch (e) {
      if (isSapPermissionError(e)) throw this.permissionError();
      if (select === MINIMAL_SELECT) throw e;
      this.log.warn(`ProductionOrders $select rejected, retrying with standard fields: ${(e as Error).message}`);
      return this.sap.getPaged<Record<string, unknown>>(this.entity, params(MINIMAL_SELECT));
    }
  }

  /** Production orders whose PostingDate (order date) is in the range, newest first. */
  async orders(from: string, to: string, top = 5000) {
    const start = isoDate(from), end = isoDate(to);
    if (start > end) throw new Error('from must be on or before to.');
    const dateField = safeField(this.cfg('SAP_PRODUCTION_ORDER_DATE_FIELD', 'PostingDate'), 'SAP_PRODUCTION_ORDER_DATE_FIELD');
    // Service Layer v2 (OData v4) wants bare dates; v1 (OData v3) wants them quoted.
    const lit = (d: string) => (this.sap.serviceLayerVersion === 1 ? `'${d}'` : d);
    const result = await this.read((sel) => ({
      '$select': sel,
      '$filter': `${dateField} ge ${lit(start)} and ${dateField} le ${lit(end)}`,
      '$orderby': `${dateField} desc,DocumentNumber desc`,
      '$top': top,
    }));
    await this.enrich(result.items);
    return result;
  }

  /**
   * Every production order SAP has not closed or cancelled (Planned or Released), all dates,
   * newest first. Flags: Completed - Not Closed, Overdue, In Process, Released, Planned.
   */
  async openOrders(top = 5000) {
    let result;
    try {
      result = await this.read((sel) => ({
        '$select': sel,
        '$filter': `ProductionOrderStatus eq 'boposPlanned' or ProductionOrderStatus eq 'boposReleased'`,
        '$orderby': 'DocumentNumber desc',
        '$top': top,
      }));
    } catch (e) {
      if (isSapPermissionError(e)) throw e; // already the clear message from read(); a retry cannot help
      // Some Service Layer builds reject enum filters; read without it and filter here.
      this.log.warn(`ProductionOrders status filter rejected, filtering in the backend: ${(e as Error).message}`);
      result = await this.read((sel) => ({ '$select': sel, '$orderby': 'DocumentNumber desc', '$top': top }));
      result.items = result.items.filter((r) => ['Planned', 'Released', 'In Process'].includes(productionStatus(r)));
    }
    await this.enrich(result.items);
    const today = new Date().toISOString().slice(0, 10);
    for (const row of result.items) {
      const late = daysLate(row.DueDate, today);
      row.DaysOverdue = late !== null && late > 0 ? late : 0;
      row.OpenFlag = openFlag(row, today);
    }
    return result;
  }

  /** Adds Status, UnitCost, Value, OpenQuantity and ProductDescription (from Items if missing). */
  private async enrich(rows: Record<string, unknown>[]) {
    const codes = [...new Set(rows.map((r) => String(r.ItemNo ?? '')).filter(Boolean))];
    const items = await this.itemInfo(codes);
    for (const row of rows) {
      const info = items.get(String(row.ItemNo ?? ''));
      const planned = num(row.PlannedQuantity);
      const completed = num(row.CompletedQuantity);
      row.Status = productionStatus(row);
      row.UnitCost = info?.cost ?? 0;
      row.Value = planned * (info?.cost ?? 0);
      row.CompletedValue = completed * (info?.cost ?? 0);
      row.OpenQuantity = Math.max(0, planned - completed);
      if (!row.ProductDescription && info?.name) row.ProductDescription = info.name;
    }
  }

  /** Item name + unit cost for each item code, read from SAP Items in batches and cached for 10 minutes. */
  private async itemInfo(codes: string[]): Promise<Map<string, ItemInfo>> {
    const out = new Map<string, ItemInfo>();
    const now = Date.now();
    const missing: string[] = [];
    for (const c of codes) {
      const hit = this.itemCache.get(c);
      if (hit && now - hit.at < ProductionService.ITEM_TTL_MS) out.set(c, hit.info);
      else missing.push(c);
    }
    if (!missing.length) return out;

    const priceField = safeField(this.cfg('SAP_PRODUCTION_ITEM_COST_FIELD', 'AvgStdPrice'), 'SAP_PRODUCTION_ITEM_COST_FIELD');
    const itemsEntity = this.cfg('SAP_ITEMS_ENTITY', 'Items');
    const BATCH = 25;
    for (let i = 0; i < missing.length; i += BATCH) {
      const chunk = missing.slice(i, i + BATCH);
      const filter = chunk.map((c) => `ItemCode eq ${quoteODataString(c)}`).join(' or ');
      try {
        const page = await this.sap.getPaged<Record<string, unknown>>(itemsEntity, {
          '$select': `ItemCode,ItemName,${priceField}`,
          '$filter': filter,
          '$top': chunk.length,
        });
        for (const it of page.items) {
          const info = { name: it.ItemName ? String(it.ItemName) : undefined, cost: num(it[priceField]) };
          out.set(String(it.ItemCode), info);
          this.itemCache.set(String(it.ItemCode), { info, at: now });
        }
      } catch (e) {
        // Value is a nice-to-have: keep the page working with quantities only.
        this.log.warn(`Could not read item costs for production orders: ${(e as Error).message}`);
        break;
      }
    }
    return out;
  }
}
