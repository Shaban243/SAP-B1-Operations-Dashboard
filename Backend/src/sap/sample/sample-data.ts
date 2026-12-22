import { SampleRow } from './sample-odata';

/**
 * Sample SAP Business One data. Every company, person, number and price is made up.
 *
 * The data is generated from a fixed seed, so it looks the same on every computer, and all dates
 * are counted back from today, so the dashboard always has recent activity. Field names match the
 * SAP Service Layer entities that the real services read.
 */

const DAYS_BACK = 420;
const CURRENCY = 'PKR';

const CUSTOMERS = [
  'Alder & Finch Traders', 'Bluegate Outfitters', 'Cedar Lane Retail', 'Copperfield Imports', 'Dunmore Workwear',
  'Eastbrook Supplies', 'Fairhaven Stores', 'Goldcrest Apparel', 'Harbourline Trading', 'Ironbridge Safety',
  'Juniper Home Goods', 'Kestrel Sportswear', 'Larkspur Fashion', 'Maplewood Wholesale', 'Northgate Gloves',
  'Oakfield Accessories', 'Pinecrest Footwear', 'Quayside Distribution', 'Redwood Industrial', 'Silverline Boutique',
  'Thornbury Exports', 'Umberfield Interiors', 'Valewood Furnishings', 'Westmere Leather Goods',
];
const VENDORS = [
  'Amberfield Hides', 'Brightwater Chemicals', 'Crestline Packaging', 'Deepdale Tanning Agents', 'Elmstone Hardware',
  'Foxglove Dyes', 'Greenvale Rawhide', 'Highmoor Logistics', 'Inkwell Printing', 'Jadestone Zippers',
  'Kingsley Threads', 'Lowfield Hides', 'Moorland Machinery', 'Newbridge Chemicals', 'Orchard Cartons', 'Pebblebrook Linings',
];
const CITIES = ['Lahore', 'Karachi', 'Sialkot', 'Faisalabad', 'Islamabad', 'Multan'];

type Group = 'finished' | 'raw';
/** code, name, unit, cost per unit (PKR), group */
const ITEMS: [string, string, string, number, Group][] = [
  ['FL-1001', 'Finished Leather Nappa Black', 'SqFt', 310, 'finished'],
  ['FL-1002', 'Finished Leather Nappa Brown', 'SqFt', 315, 'finished'],
  ['FL-1003', 'Finished Leather Suede Tan', 'SqFt', 240, 'finished'],
  ['FL-1004', 'Finished Leather Full Grain Cognac', 'SqFt', 390, 'finished'],
  ['FL-1005', 'Finished Leather Milled Grey', 'SqFt', 285, 'finished'],
  ['FL-1006', 'Finished Leather Nubuck Sand', 'SqFt', 330, 'finished'],
  ['FL-1007', 'Lining Leather Natural', 'SqFt', 165, 'finished'],
  ['FL-1008', 'Upholstery Leather Ivory', 'SqFt', 360, 'finished'],
  ['GL-2001', 'Work Gloves Cowhide Medium', 'Pair', 620, 'finished'],
  ['GL-2002', 'Work Gloves Cowhide Large', 'Pair', 640, 'finished'],
  ['GL-2003', 'Driving Gloves Black', 'Pair', 980, 'finished'],
  ['GL-2004', 'Welding Gloves Heavy Duty', 'Pair', 890, 'finished'],
  ['GL-2005', 'Winter Gloves Lined', 'Pair', 1120, 'finished'],
  ['GL-2006', 'Gardening Gloves Suede', 'Pair', 480, 'finished'],
  ['AC-3001', 'Leather Belt Classic Black', 'Pcs', 760, 'finished'],
  ['AC-3002', 'Leather Belt Casual Brown', 'Pcs', 740, 'finished'],
  ['AC-3003', 'Bifold Wallet Pebble Grain', 'Pcs', 890, 'finished'],
  ['AC-3004', 'Card Holder Slim', 'Pcs', 420, 'finished'],
  ['AC-3005', 'Laptop Sleeve 14 inch', 'Pcs', 2150, 'finished'],
  ['AC-3006', 'Key Fob Assorted', 'Pcs', 140, 'finished'],
  ['JK-4001', 'Biker Jacket Black Medium', 'Pcs', 9800, 'finished'],
  ['JK-4002', 'Biker Jacket Black Large', 'Pcs', 9950, 'finished'],
  ['JK-4003', 'Bomber Jacket Brown Medium', 'Pcs', 10400, 'finished'],
  ['BG-5001', 'Tote Bag Tan', 'Pcs', 4600, 'finished'],
  ['BG-5002', 'Messenger Bag Dark Brown', 'Pcs', 5900, 'finished'],
  ['RM-6001', 'Raw Cow Hide Grade A', 'Pcs', 5200, 'raw'],
  ['RM-6002', 'Raw Cow Hide Grade B', 'Pcs', 4100, 'raw'],
  ['RM-6003', 'Wet Blue Cow', 'SqFt', 175, 'raw'],
  ['RM-6004', 'Wet Blue Buffalo', 'SqFt', 150, 'raw'],
  ['RM-6005', 'Crust Leather Goat', 'SqFt', 205, 'raw'],
  ['CH-7001', 'Tanning Agent TA-20', 'Kg', 460, 'raw'],
  ['CH-7002', 'Fat Liquor FL-8', 'Kg', 690, 'raw'],
  ['CH-7003', 'Leather Dye Black', 'Kg', 2100, 'raw'],
  ['CH-7004', 'Leather Dye Brown', 'Kg', 2050, 'raw'],
  ['CH-7005', 'Finishing Resin RS-4', 'Kg', 840, 'raw'],
  ['CH-7006', 'Industrial Salt', 'Kg', 38, 'raw'],
  ['PK-8001', 'Export Carton Large', 'Pcs', 185, 'raw'],
  ['PK-8002', 'Export Carton Small', 'Pcs', 110, 'raw'],
  ['PK-8003', 'Dust Bag Cotton', 'Pcs', 75, 'raw'],
  ['TR-9001', 'Metal Zipper 20 cm', 'Pcs', 62, 'raw'],
  ['TR-9002', 'Belt Buckle Antique', 'Pcs', 145, 'raw'],
  ['TR-9003', 'Nylon Thread Black', 'Roll', 320, 'raw'],
  ['TR-9004', 'Polyester Lining', 'Meter', 210, 'raw'],
  ['TR-9005', 'Snap Button Set', 'Set', 28, 'raw'],
];
const WAREHOUSES = ['MAIN', 'STORE-2', 'FACTORY'];

/** Small seeded random generator (mulberry32): same sequence every run. */
function randomFrom(seed: number) {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function buildSampleData(today: string): Record<string, SampleRow[]> {
  const rnd = randomFrom(20260);
  const int = (min: number, max: number) => min + Math.floor(rnd() * (max - min + 1));
  const chance = (p: number) => rnd() < p;
  const pick = <T>(list: readonly T[]) => list[Math.floor(rnd() * list.length)];
  /** Earlier entries are picked more often, so there are clear top customers and vendors. */
  const pickTop = <T>(list: readonly T[]) => list[Math.floor(rnd() ** 1.6 * list.length)];
  const base = Date.parse(`${today}T00:00:00Z`);
  const day = (offset: number) => new Date(base + offset * 86_400_000).toISOString().slice(0, 10);

  const customers = CUSTOMERS.map((name, i) => ({ code: `C${String(i + 1).padStart(4, '0')}`, name }));
  const vendors = VENDORS.map((name, i) => ({ code: `V${String(i + 1).padStart(4, '0')}`, name }));
  const finished = ITEMS.filter((i) => i[4] === 'finished');
  const raw = ITEMS.filter((i) => i[4] === 'raw');

  const makeLines = (items: typeof ITEMS, target: number, markup: number, open: boolean): SampleRow[] => {
    const count = int(1, 4);
    const chosen = new Set<(typeof ITEMS)[number]>();
    while (chosen.size < count) chosen.add(pick(items));
    return [...chosen].map(([code, name, uom, cost], n) => {
      const price = Math.round(cost * markup);
      const quantity = Math.max(1, Math.round((target / count) * (0.7 + rnd() * 0.6) / price));
      return {
        LineNum: n, ItemCode: code, ItemDescription: name, Quantity: quantity, RemainingOpenQuantity: open ? quantity : 0,
        UnitPrice: price, Price: price, Currency: CURRENCY, LineTotal: quantity * price, UoMCode: uom,
        WarehouseCode: pick(WAREHOUSES), LineStatus: open ? 'bost_Open' : 'bost_Close',
      };
    });
  };

  const makeDoc = (o: {
    num: number; date: string; due: string; partner: { code: string; name: string }; lines: SampleRow[];
    status: 'open' | 'closed' | 'cancelled'; paidShare?: number; comments?: string;
  }): SampleRow => {
    const net = o.lines.reduce((s, l) => s + Number(l.LineTotal), 0);
    const vat = Math.round(net * 0.18);
    const total = net + vat;
    return {
      DocEntry: o.num + 10_000, DocNum: o.num, DocDate: o.date, DocDueDate: o.due, TaxDate: o.date,
      CardCode: o.partner.code, CardName: o.partner.name, NumAtCard: `REF-${o.num}`,
      DocTotal: total, VatSum: vat, DocCurrency: CURRENCY, PaidToDate: Math.round(total * (o.paidShare ?? 0)),
      DocumentStatus: o.status === 'open' ? 'bost_Open' : 'bost_Close', Cancelled: o.status === 'cancelled' ? 'tYES' : 'tNO',
      Comments: o.comments ?? '', DocumentLines: o.lines,
    };
  };

  /** Day offsets from oldest to today, skipping most Sundays. The last entries are always today. */
  const activityDays = (perDay: number) => {
    const out: number[] = [];
    for (let d = -DAYS_BACK; d < 0; d++) {
      if (new Date(base + d * 86_400_000).getUTCDay() === 0 && chance(0.85)) continue;
      let n = perDay * (0.75 + 0.5 * ((d + DAYS_BACK) / DAYS_BACK)); // gentle growth over the year
      for (; n > 0; n--) if (chance(Math.min(1, n))) out.push(d);
    }
    out.push(0, 0);
    return out;
  };

  /* ---- Sales ---- */
  const Quotations: SampleRow[] = [], Orders: SampleRow[] = [], DeliveryNotes: SampleRow[] = [], Invoices: SampleRow[] = [], CreditNotes: SampleRow[] = [];
  const receivable = new Map<string, number>();
  let quote = 2001, delivery = 7001, invoice = 8001, credit = 9001;

  activityDays(1.05).forEach((d, i) => {
    const partner = pickTop(customers);
    const markup = 1.35 + rnd() * 0.25;
    const target = int(150, 1900) * 1000;
    const cancelled = d < -10 && chance(0.04);
    const shipped = !cancelled && (d < -25 ? chance(0.96) : d < -6 ? chance(0.7) : false);
    const lines = makeLines(finished, target, markup, !shipped && !cancelled);

    if (chance(0.45)) {
      const won = d - int(3, 12);
      Quotations.push(makeDoc({ num: quote++, date: day(won), due: day(won + 30), partner, lines, status: 'closed' }));
    }
    Orders.push(makeDoc({
      num: 4700 + i, date: day(d), due: day(d + int(10, 30)), partner, lines,
      status: cancelled ? 'cancelled' : shipped ? 'closed' : 'open', comments: chance(0.2) ? 'Deliver in one shipment' : '',
    }));
    if (!shipped) return;

    const sent = Math.min(0, d + int(2, 6));
    DeliveryNotes.push(makeDoc({ num: delivery++, date: day(sent), due: day(sent), partner, lines, status: 'closed' }));

    const billed = Math.min(0, sent + int(0, 2));
    const terms = pick([15, 30, 30, 45]);
    const voided = chance(0.035);
    const late = -billed - terms; // days past the due date
    const paidShare = voided ? 0 : late > 45 ? (chance(0.96) ? 1 : 0.5) : late > 0 ? pick([1, 1, 1, 0.5, 0]) : pick([1, 0.4, 0, 0, 0]);
    const doc = makeDoc({
      num: invoice++, date: day(billed), due: day(billed + terms), partner, lines,
      status: voided ? 'cancelled' : paidShare === 1 ? 'closed' : 'open', paidShare,
    });
    Invoices.push(doc);
    if (!voided) receivable.set(partner.code, (receivable.get(partner.code) ?? 0) + Number(doc.DocTotal) - Number(doc.PaidToDate));
    if (!voided && chance(0.03)) {
      const back = Math.min(0, billed + int(4, 15));
      CreditNotes.push(makeDoc({ num: credit++, date: day(back), due: day(back), partner, lines: lines.slice(0, 1), status: 'closed', comments: 'Quality return' }));
    }
  });
  // A few quotations still waiting for the customer's answer
  for (let i = 0; i < 6; i++) {
    const d = -int(0, 12);
    Quotations.push(makeDoc({ num: quote++, date: day(d), due: day(d + 30), partner: pick(customers), lines: makeLines(finished, 600_000, 1.5, true), status: 'open' }));
  }

  /* ---- Purchasing ---- */
  const PurchaseOrders: SampleRow[] = [], PurchaseDeliveryNotes: SampleRow[] = [], PurchaseInvoices: SampleRow[] = [];
  const payable = new Map<string, number>();
  let grpo = 3001, bill = 6001;

  activityDays(0.62).forEach((d, i) => {
    const partner = pickTop(vendors);
    const lead = int(8, 30);
    const cancelled = d < -10 && chance(0.04);
    const received = !cancelled && (d + lead < -20 ? chance(0.97) : d + lead < 0 ? chance(0.75) : false);
    const lines = makeLines(raw, int(120, 1150) * 1000, 1, !received && !cancelled);
    PurchaseOrders.push(makeDoc({
      num: 1001 + i, date: day(d), due: day(d + lead), partner, lines,
      status: cancelled ? 'cancelled' : received ? 'closed' : 'open', comments: chance(0.15) ? 'Urgent for production' : '',
    }));
    if (!received) return;

    const arrived = Math.min(0, d + lead + int(-4, 5));
    const invoiced = arrived < -30 ? chance(0.97) : chance(0.55);
    PurchaseDeliveryNotes.push(makeDoc({
      num: grpo++, date: day(arrived), due: day(arrived + 15), partner, lines, status: invoiced ? 'closed' : 'open',
    }));
    if (!invoiced) return;

    const billed = Math.min(0, arrived + int(1, 8));
    const terms = pick([15, 30, 45]);
    const late = -billed - terms;
    const voided = chance(0.03);
    const paidShare = voided ? 0 : late > 30 ? 1 : late > 0 ? pick([1, 1, 0.5]) : pick([1, 0, 0]);
    const doc = makeDoc({
      num: bill++, date: day(billed), due: day(billed + terms), partner, lines,
      status: voided ? 'cancelled' : paidShare === 1 ? 'closed' : 'open', paidShare,
    });
    PurchaseInvoices.push(doc);
    if (!voided) payable.set(partner.code, (payable.get(partner.code) ?? 0) + Number(doc.DocTotal) - Number(doc.PaidToDate));
  });

  /* ---- Production ---- */
  const ProductionOrders: SampleRow[] = activityDays(0.5).map((d, i) => {
    const [code, name, uom, cost] = pick(finished);
    const planned = Math.max(5, Math.round(int(150, 1400) * 1000 / cost / 10) * 10);
    const length = int(7, 28);
    const end = d + length;
    let status = 'boposClosed', completed = planned;
    if (d < -5 && chance(0.04)) { status = 'boposCancelled'; completed = 0; }
    else if (d > -10) { status = chance(0.6) ? 'boposPlanned' : 'boposReleased'; completed = 0; }
    else if (end > -10 || chance(0.03)) {
      status = 'boposReleased';
      completed = chance(0.12) ? planned : chance(0.25) ? 0 : Math.round(planned * Math.min(0.95, Math.max(0.1, -d / length)));
    }
    const closed = status === 'boposClosed';
    return {
      AbsoluteEntry: 500 + i, DocumentNumber: 2001 + i, ItemNo: code, ProductDescription: name, ProductionOrderStatus: status,
      ProductionOrderType: 'bopotStandard', PlannedQuantity: planned, CompletedQuantity: completed,
      RejectedQuantity: completed > 0 && chance(0.3) ? Math.max(1, Math.round(planned * 0.01)) : 0,
      PostingDate: day(d), StartDate: day(d + 1), DueDate: day(end), ReleaseDate: status === 'boposPlanned' ? null : day(d + 1),
      ClosingDate: closed ? day(Math.min(0, end + int(-3, 4))) : null, CustomerCode: pickTop(customers).code,
      Warehouse: 'FACTORY', InventoryUOM: uom, Remarks: '',
    };
  });

  /* ---- Master data ---- */
  const Items: SampleRow[] = ITEMS.map(([code, name, uom, cost, group], i) => {
    const typical = Math.max(20, Math.round((group === 'finished' ? 1_600_000 : 900_000) / cost));
    const minimum = Math.round(typical * 0.12);
    const empty = i % 15 === 7;
    const short = i % 6 === 2;
    const warehouses = WAREHOUSES.map((WarehouseCode, n) => {
      const share = [0.6, 0.25, 0.15][n];
      let inStock = empty ? 0 : Math.round(typical * share * (0.7 + rnd() * 0.8));
      const minimal = n === 0 ? minimum : 0;
      if (short && n === 0) inStock = Math.round(minimum * rnd());
      return { WarehouseCode, InStock: inStock, Committed: Math.round(inStock * 0.1), Ordered: 0, MinimalStock: minimal };
    });
    return {
      ItemCode: code, ItemName: name, InventoryItem: 'tYES', ItemsGroupCode: group === 'finished' ? 101 : 102, InventoryUOM: uom,
      QuantityOnStock: warehouses.reduce((s, w) => s + w.InStock, 0), MinInventory: minimum, AvgStdPrice: cost,
      QuantityOrderedFromVendors: group === 'raw' ? Math.round(typical * 0.2) : 0,
      QuantityOrderedByCustomers: group === 'finished' ? Math.round(typical * 0.15) : 0,
      ItemWarehouseInfoCollection: warehouses,
    };
  });

  const partner = (p: { code: string; name: string }, i: number, type: string, balance: number): SampleRow => ({
    CardCode: p.code, CardName: p.name, CardType: type, CurrentAccountBalance: balance,
    EmailAddress: `accounts@${p.name.toLowerCase().replace(/[^a-z]+/g, '-')}.example.com`,
    City: CITIES[i % CITIES.length], Country: 'PK', Currency: CURRENCY, Frozen: 'tNO',
  });
  const BusinessPartners = [
    ...customers.map((c, i) => partner(c, i, 'cCustomer', receivable.get(c.code) ?? 0)),
    // SAP stores what we owe a supplier as a negative (credit) balance.
    ...vendors.map((v, i) => partner(v, i, 'cSupplier', -(payable.get(v.code) ?? 0))),
  ];

  return {
    BusinessPartners, Items, Quotations, Orders, DeliveryNotes, Invoices, CreditNotes,
    PurchaseOrders, PurchaseDeliveryNotes, PurchaseInvoices, ProductionOrders,
  };
}
