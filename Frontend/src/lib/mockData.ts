/**
 * Fixed sample figures for the panels that have no backend endpoint: the whole Finance page and four
 * panels on the Inventory page. Those panels are marked "Static sample" in the app.
 * Everything else comes from the backend, which serves SAP data or generated sample data.
 */

export const financeAging = [
  { bucket: 'Current', receivable: 18700000, payable: 3300000 },
  { bucket: '1-30', receivable: 12100000, payable: 2600000 },
  { bucket: '31-60', receivable: 5600000, payable: 0 },
  { bucket: '61-90', receivable: 1400000, payable: 0 },
  { bucket: '91+', receivable: 5600000, payable: 0 },
];

export const workingCapital = [
  { month: 'Jan', net: 31_000_000, gross: 78_000_000 },
  { month: 'Feb', net: 28_000_000, gross: 74_000_000 },
  { month: 'Mar', net: 33_000_000, gross: 81_000_000 },
  { month: 'Apr', net: 34_000_000, gross: 83_000_000 },
  { month: 'May', net: 37_000_000, gross: 88_000_000 },
  { month: 'Jun', net: 40_000_000, gross: 92_000_000 },
  { month: 'Jul', net: 38_000_000, gross: 90_000_000 },
  { month: 'Aug', net: 43_000_000, gross: 96_000_000 },
  { month: 'Sep', net: 42_000_000, gross: 95_000_000 },
  { month: 'Oct', net: 48_000_000, gross: 103_000_000 },
  { month: 'Nov', net: 46_000_000, gross: 101_000_000 },
  { month: 'Dec', net: 50_000_000, gross: 106_000_000 },
];

export const profitAndLoss = [
  { month: 'Jan', sales: 28400000, cogs: 18500000, oe: 4500000, profit: 5400000 },
  { month: 'Feb', sales: 24100000, cogs: 15900000, oe: 4100000, profit: 4100000 },
  { month: 'Mar', sales: 28800000, cogs: 19300000, oe: 4600000, profit: 4900000 },
  { month: 'Apr', sales: 27800000, cogs: 18100000, oe: 4700000, profit: 5000000 },
  { month: 'May', sales: 34900000, cogs: 23000000, oe: 5600000, profit: 6300000 },
  { month: 'Jun', sales: 33200000, cogs: 22200000, oe: 5600000, profit: 5400000 },
  { month: 'Jul', sales: 31500000, cogs: 20500000, oe: 5000000, profit: 6000000 },
  { month: 'Aug', sales: 35700000, cogs: 23600000, oe: 6100000, profit: 6000000 },
  { month: 'Sep', sales: 33100000, cogs: 22200000, oe: 5300000, profit: 5600000 },
  { month: 'Oct', sales: 39700000, cogs: 25800000, oe: 6700000, profit: 7200000 },
  { month: 'Nov', sales: 34500000, cogs: 22800000, oe: 5500000, profit: 6200000 },
  { month: 'Dec', sales: 36000000, cogs: 24100000, oe: 6100000, profit: 5800000 },
];

export const financeSummary = {
  totalReceivable: 43400000,
  totalPayable: 5900000,
  equityRatio: 62.5,
  debtEquity: 0.6,
  currentRatio: { value: 1.9, max: 3 },
  dsi: { value: 48, max: 90 },
  dso: { value: 42, max: 90 },
  dpo: { value: 9, max: 90 },
};

export const inventoryCategoryMix = [
  { name: 'Finished Goods', value: 38, color: '#4f46e5' },
  { name: 'Raw Material', value: 29, color: '#14b8a6' },
  { name: 'Components', value: 21, color: '#f59e0b' },
  { name: 'Packaging', value: 12, color: '#8b5cf6' },
];

export const inventoryFlow = [
  { time: '1am', stock: 180, sales: 60 },
  { time: '4am', stock: 220, sales: 90 },
  { time: '7am', stock: 340, sales: 210 },
  { time: '10am', stock: 520, sales: 430 },
  { time: '1pm', stock: 610, sales: 520 },
  { time: '4pm', stock: 540, sales: 610 },
  { time: '7pm', stock: 460, sales: 540 },
  { time: '10pm', stock: 400, sales: 360 },
];

export const stockLevelsByDay = [
  { day: 'Mon', inStock: 120, lowStock: 30, outOfStock: 8 },
  { day: 'Tue', inStock: 150, lowStock: 25, outOfStock: 5 },
  { day: 'Wed', inStock: 95, lowStock: 40, outOfStock: 12 },
  { day: 'Thu', inStock: 130, lowStock: 20, outOfStock: 6 },
  { day: 'Fri', inStock: 110, lowStock: 35, outOfStock: 10 },
  { day: 'Sat', inStock: 140, lowStock: 18, outOfStock: 4 },
  { day: 'Sun', inStock: 90, lowStock: 22, outOfStock: 7 },
];

export const recentActivity = [
  { label: 'Stock recount completed - Warehouse 2', time: '22d ago', tone: 'neutral' as const },
  { label: 'Shipment #SH-4821 dispatched', time: '13h ago', tone: 'neutral' as const },
  { label: 'Low stock alert - Chrome Buckles', time: '3d ago', tone: 'warn' as const },
  { label: 'Stock recount completed - Warehouse 1', time: '12h ago', tone: 'neutral' as const },
];
