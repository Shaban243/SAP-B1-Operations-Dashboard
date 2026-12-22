import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SapClientService } from '../sap/sap-client.service';
import { safeSelect } from '../sap/odata.util';
 
function safeField(name: string, envKey: string): string {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error(`Invalid field name in ${envKey}.`);
  return name;
}
 
function isNo(raw: unknown): boolean {
  if (typeof raw === 'boolean') return !raw;
  const v = String(raw ?? '').trim().toLowerCase();
  return v === 'tno' || v === 'no' || v === 'n' || v === 'false';
}
 
/** One row of an item's ItemWarehouseInfoCollection (SAP table OITW). */
interface WarehouseRow {
  WarehouseCode?: string;
  InStock?: number;
  MinimalStock?: number;
  [key: string]: unknown;
}
 
/** An item with its stock worked out from both the item master (OITM) and its warehouses (OITW). */
interface StockItem {
  ItemCode: string;
  ItemName: string;
  QuantityOnStock: number;
  MinInventory: number;
  InventoryUOM: string | null;
  Warehouses: { WarehouseCode: string; InStock: number; MinimalStock: number }[];
}
 
const CACHE_MS = 60_000;
 
@Injectable()
export class InventoryService {
  private readonly log = new Logger(InventoryService.name);
  private cache?: { key: number; at: number; promise: Promise<{ items: StockItem[]; pagesRead: number; truncated: boolean }> };
  constructor(private readonly sap: SapClientService, private readonly config: ConfigService) {}
  balance(top = 100) {
    return this.sap.getPaged<Record<string, unknown>>(
      this.config.getOrThrow<string>('SAP_INVENTORY_ENTITY'),
      { '$select': safeSelect(this.config.getOrThrow<string>('SAP_INVENTORY_SELECT')), '$top': top },
    );
  }
 
  private cfg(key: string, fallback: string): string {
    const v = this.config.get<string>(key);
    return v && String(v).trim() ? String(v).trim() : fallback;
  }
 
  /**
   * Reads every item together with its per-warehouse stock.
   *
   * Why warehouses: in SAP B1 the real on-hand quantity and the minimum level are usually kept per warehouse
   * (Item Master > Inventory Data tab, table OITW: InStock, MinimalStock). The item-level QuantityOnStock /
   * MinInventory can be 0 even when stock exists, so filtering only on them returns nothing.
   * The frontend asks for in-stock and low-stock at the same time, so one SAP read is shared for 60 seconds.
   */
  private loadItems(top: number) {
    const now = Date.now();
    if (this.cache && this.cache.key === top && now - this.cache.at < CACHE_MS) return this.cache.promise;
    const promise = this.fetchItems(top);
    this.cache = { key: top, at: now, promise };
    promise.catch(() => { if (this.cache?.promise === promise) this.cache = undefined; });
    return promise;
  }
 
  private async fetchItems(top: number) {
    const entity = this.cfg('SAP_INVENTORY_ENTITY', 'Items');
    const qty = safeField(this.cfg('SAP_INVENTORY_QTY_FIELD', 'QuantityOnStock'), 'SAP_INVENTORY_QTY_FIELD');
    const min = safeField(this.cfg('SAP_INVENTORY_MIN_FIELD', 'MinInventory'), 'SAP_INVENTORY_MIN_FIELD');
    const uom = safeField(this.cfg('SAP_INVENTORY_UOM_FIELD', 'InventoryUOM'), 'SAP_INVENTORY_UOM_FIELD');
    const attempts = [
      `ItemCode,ItemName,InventoryItem,${qty},${min},${uom},ItemWarehouseInfoCollection`,
      `ItemCode,ItemName,${qty},${min},ItemWarehouseInfoCollection`,
      `ItemCode,ItemName,${qty},${min}`,
    ];
    let result;
    let lastError: unknown;
    for (const select of attempts) {
      try {
        result = await this.sap.getPaged<Record<string, unknown>>(entity, {
          '$select': safeSelect(select), '$orderby': 'ItemCode asc', '$top': top,
        });
        break;
      } catch (e) {
        lastError = e;
        this.log.warn(`Inventory read with $select=${select} failed: ${(e as Error).message}`);
      }
    }
    if (!result) throw lastError;
 
    const items: StockItem[] = result.items
      .filter((i) => !isNo(i.InventoryItem)) // skip non-inventory (service) items when SAP tells us
      .map((i) => {
        const whRows = Array.isArray(i.ItemWarehouseInfoCollection) ? (i.ItemWarehouseInfoCollection as WarehouseRow[]) : [];
        const Warehouses = whRows.map((w) => ({
          WarehouseCode: String(w.WarehouseCode ?? ''),
          InStock: Number(w.InStock) || 0,
          MinimalStock: Number(w.MinimalStock) || 0,
        }));
        const whTotal = Warehouses.reduce((s, w) => s + w.InStock, 0);
        return {
          ItemCode: String(i.ItemCode ?? ''),
          ItemName: String(i.ItemName ?? ''),
          // Prefer the warehouse total; fall back to the item-level figure if no warehouse rows came back.
          QuantityOnStock: Warehouses.length ? whTotal : Number(i[qty]) || 0,
          MinInventory: Number(i[min]) || 0,
          InventoryUOM: i[uom] == null ? null : String(i[uom]),
          Warehouses,
        };
      });
    this.log.log(`Inventory: read ${items.length} items from SAP (${result.pagesRead} page(s)${result.truncated ? ', truncated' : ''}).`);
    return { items, pagesRead: result.pagesRead, truncated: result.truncated };
  }
 
  /** Items currently in stock (total quantity on hand across warehouses > 0), highest quantity first. */
  async inStock(top = 5000) {
    const r = await this.loadItems(top);
    const items = r.items
      .filter((i) => i.QuantityOnStock > 0)
      .map(({ Warehouses: _w, ...rest }) => ({
        ...rest,
        // Minimum used for the status badge: item-level minimum, else the sum of warehouse minimums.
        MinInventory: rest.MinInventory || _w.reduce((s, w) => s + w.MinimalStock, 0),
      }))
      .sort((a, b) => b.QuantityOnStock - a.QuantityOnStock);
    const totalUnits = items.reduce((s, i) => s + i.QuantityOnStock, 0);
    const units = new Map<string, number>();
    for (const i of r.items) for (const w of i.Warehouses) units.set(w.WarehouseCode, (units.get(w.WarehouseCode) ?? 0) + w.InStock);
    const byWarehouse = [...units].map(([warehouse, total]) => ({ warehouse, units: total })).sort((a, b) => b.units - a.units);
    return { items, totalUnits, byWarehouse, pagesRead: r.pagesRead, truncated: r.truncated };
  }
 
  /**
   * Low stock items: stock at or below the minimum inventory level set in SAP.
   *  - Warehouse level (OITW.MinimalStock > 0): one row per warehouse where InStock <= MinimalStock.
   *  - Item level (OITM.MinInventory > 0, no warehouse minimums): one row when total stock <= MinInventory.
   * Biggest shortage first.
   */
  async lowStock(top = 5000) {
    const r = await this.loadItems(top);
    const rows: {
      ItemCode: string; ItemName: string; Warehouse: string; QuantityOnStock: number;
      MinInventory: number; Shortage: number; InventoryUOM: string | null;
    }[] = [];
    for (const i of r.items) {
      const whMins = i.Warehouses.filter((w) => w.MinimalStock > 0);
      if (whMins.length) {
        for (const w of whMins) {
          if (w.InStock <= w.MinimalStock) {
            rows.push({
              ItemCode: i.ItemCode, ItemName: i.ItemName, Warehouse: w.WarehouseCode, QuantityOnStock: w.InStock,
              MinInventory: w.MinimalStock, Shortage: w.MinimalStock - w.InStock, InventoryUOM: i.InventoryUOM,
            });
          }
        }
      } else if (i.MinInventory > 0 && i.QuantityOnStock <= i.MinInventory) {
        rows.push({
          ItemCode: i.ItemCode, ItemName: i.ItemName, Warehouse: 'All', QuantityOnStock: i.QuantityOnStock,
          MinInventory: i.MinInventory, Shortage: i.MinInventory - i.QuantityOnStock, InventoryUOM: i.InventoryUOM,
        });
      }
    }
    rows.sort((a, b) => b.Shortage - a.Shortage || a.ItemCode.localeCompare(b.ItemCode));
    return { items: rows, pagesRead: r.pagesRead, truncated: r.truncated };
  }
}
 