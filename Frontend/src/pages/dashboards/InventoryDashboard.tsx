import { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, Boxes, MapPin, PackageX, Search } from 'lucide-react';
import Topbar from '../../components/Topbar';
import StatCard from '../../components/StatCard';
import DataTable, { type Column } from '../../components/DataTable';
import { SampleBadge, SampleNotice } from '../../components/SampleNotice';
import { backendApi, type SapInventoryItem, type SapLowStockItem } from '../../lib/api';
import { formatNumber } from '../../lib/format';
import { inventoryCategoryMix, inventoryFlow, recentActivity, stockLevelsByDay } from '../../lib/mockData';
 
const LOW_STOCK_THRESHOLD = 50;
 
/** Low Stock = at or below the item's SAP minimum inventory level; falls back to LOW_STOCK_THRESHOLD if SAP sent no minimum. */
function stockStatus(qty: number, minLevel?: number): { label: string; className: string } {
  if (qty <= 0) return { label: 'Out of Stock', className: 'bg-rose-50 text-accent-rose' };
  const isLow = minLevel !== undefined ? minLevel > 0 && qty <= minLevel : qty < LOW_STOCK_THRESHOLD;
  if (isLow) return { label: 'Low Stock', className: 'bg-amber-50 text-accent-amber' };
  return { label: 'In Stock', className: 'bg-emerald-50 text-accent-green' };
}
 
export default function InventoryDashboard() {
  const [items, setItems] = useState<SapInventoryItem[]>([]);
  const [, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [inStockItems, setInStockItems] = useState<SapInventoryItem[]>([]);
  const [unitsInStock, setUnitsInStock] = useState(0);
  const [byWarehouse, setByWarehouse] = useState<{ warehouse: string; units: number }[]>([]);
  const [inStockLoading, setInStockLoading] = useState(true);
  const [lowStockItems, setLowStockItems] = useState<SapLowStockItem[]>([]);
  const [lowStockLoading, setLowStockLoading] = useState(true);
  const [truncated, setTruncated] = useState(false);
  const [liveError, setLiveError] = useState<string | null>(null);
 
  useEffect(() => {
    let cancelled = false;
    backendApi
      .inventoryBalance(5000)
      .then((res) => {
        if (!cancelled) setItems(res.items);
      })
      .catch((err) => {
        if (!cancelled) setError(err?.response?.data?.message ?? err.message ?? 'Failed to load inventory.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
 
  // Live SAP data: items currently in stock (Qty > 0) and items at or below their SAP minimum inventory level.
  useEffect(() => {
    let cancelled = false;
    const fail = (err: any) => {
      if (!cancelled) setLiveError(err?.response?.data?.message ?? err?.message ?? 'Failed to load stock from SAP.');
    };
    backendApi
      .inventoryInStock(5000)
      .then((res) => {
        if (!cancelled) {
          setInStockItems(res.items);
          setUnitsInStock(res.totalUnits);
          setByWarehouse(res.byWarehouse ?? []);
          if (res.truncated) setTruncated(true);
        }
      })
      .catch(fail)
      .finally(() => {
        if (!cancelled) setInStockLoading(false);
      });
    backendApi
      .inventoryLowStock(5000)
      .then((res) => {
        if (!cancelled) setLowStockItems(res.items);
      })
      .catch(fail)
      .finally(() => {
        if (!cancelled) setLowStockLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);
 
  const inStockSorted = useMemo(
    () => [...inStockItems].sort((a, b) => (Number(b.QuantityOnStock) || 0) - (Number(a.QuantityOnStock) || 0)),
    [inStockItems],
  );
  const lowStockItemCount = useMemo(() => new Set(lowStockItems.map((i) => i.ItemCode)).size, [lowStockItems]);
  const outOfStockCount = items.filter((i) => (Number(i.QuantityOnStock) || 0) <= 0).length;
 
  const filtered = inStockSorted.filter((i) =>
    `${i.ItemCode} ${i.ItemName}`.toLowerCase().includes(query.toLowerCase()),
  );
 
  const lowStockColumns: Column<SapLowStockItem>[] = [
    { header: 'Item Code', render: (r) => <span className="font-medium text-ink-900">{r.ItemCode}</span> },
    { header: 'Item Name', render: (r) => r.ItemName },
    { header: 'Warehouse', render: (r) => r.Warehouse },
    { header: 'Qty on Stock', render: (r) => formatNumber(Number(r.QuantityOnStock) || 0), className: 'text-right' },
    { header: 'Minimum Level', render: (r) => formatNumber(Number(r.MinInventory) || 0), className: 'text-right' },
    {
      header: 'Shortage',
      render: (r) => <span className="font-medium text-accent-amber">{formatNumber(Number(r.Shortage) || 0)}</span>,
      className: 'text-right',
    },
  ];
 
  const columns: Column<SapInventoryItem>[] = [
    { header: 'Item Code', render: (r) => <span className="font-medium text-ink-900">{r.ItemCode}</span> },
    { header: 'Item Name', render: (r) => r.ItemName },
    { header: 'Qty on Stock', render: (r) => formatNumber(Number(r.QuantityOnStock) || 0), className: 'text-right' },
    {
      header: 'Status',
      render: (r) => {
        const min = r.MinInventory === undefined || r.MinInventory === null ? undefined : Number(r.MinInventory) || 0;
        const s = stockStatus(Number(r.QuantityOnStock) || 0, min);
        return <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${s.className}`}>{s.label}</span>;
      },
    },
  ];
 
  return (
    <div>
      <Topbar title="Inventory" subtitle="Item stock — SAP Items entity" />
      <div className="space-y-6 p-6">
        {error && (
          <p className="rounded-xl border border-accent-rose/30 bg-rose-50 p-4 text-sm text-accent-rose">{error}</p>
        )}
        {truncated && (
          <p className="rounded-xl border border-accent-amber/30 bg-amber-50 p-4 text-sm text-accent-amber">
            SAP has more than 5,000 items, so only the first 5,000 (by item code) are counted below.
          </p>
        )}
        {liveError && (
          <p className="rounded-xl border border-accent-rose/30 bg-rose-50 p-4 text-sm text-accent-rose">{liveError}</p>
        )}
 
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Total SKUs" value={formatNumber(items.length)} icon={Boxes} tint="brand" />
          <StatCard label="Total Units in Stock" value={inStockLoading ? '…' : formatNumber(unitsInStock)} icon={Boxes} tint="teal" />
          <StatCard label="Low Stock Items" value={lowStockLoading ? '…' : formatNumber(lowStockItemCount)} icon={AlertTriangle} tint="amber" />
          <StatCard label="Out of Stock Items" value={formatNumber(outOfStockCount)} icon={PackageX} tint="rose" />
        </div>
 
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="card p-5 xl:col-span-2">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-ink-900">Inventory Flow &amp; Sales Performance</p>
              <SampleBadge />
            </div>
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={inventoryFlow}>
                  <defs>
                    <linearGradient id="stockGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#4f46e5" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#4f46e5" stopOpacity={0} />
                    </linearGradient>
                    <linearGradient id="salesGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#14b8a6" stopOpacity={0.35} />
                      <stop offset="100%" stopColor="#14b8a6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis dataKey="time" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Area type="monotone" dataKey="stock" name="Stock" stroke="#4f46e5" fill="url(#stockGrad)" strokeWidth={2} />
                  <Area type="monotone" dataKey="sales" name="Sales" stroke="#14b8a6" fill="url(#salesGrad)" strokeWidth={2} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
 
          <div className="card p-5">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-ink-900">Stock Distribution by Category</p>
              <SampleBadge />
            </div>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie data={inventoryCategoryMix} dataKey="value" nameKey="name" innerRadius={48} outerRadius={75} paddingAngle={2}>
                    {inventoryCategoryMix.map((d) => (
                      <Cell key={d.name} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-2 space-y-1.5">
              {inventoryCategoryMix.map((d) => (
                <div key={d.name} className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-ink-700">
                    <span className="h-2 w-2 rounded-full" style={{ backgroundColor: d.color }} />
                    {d.name}
                  </span>
                  <span className="text-ink-500">{d.value}%</span>
                </div>
              ))}
            </div>
          </div>
        </div>
 
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
          <div className="card p-5 xl:col-span-1">
            <p className="mb-4 flex items-center gap-2 text-sm font-semibold text-ink-900">
              <MapPin size={16} className="text-brand-600" /> Units by Warehouse
            </p>
            <ul className="space-y-4">
              {byWarehouse.map((w) => (
                <li key={w.warehouse}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium text-ink-700">{w.warehouse}</span>
                    <span className="text-ink-500">{formatNumber(w.units)}</span>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-surface-muted">
                    <div className="h-full rounded-full bg-brand-600" style={{ width: `${(w.units / (byWarehouse[0]?.units || 1)) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
            {!inStockLoading && byWarehouse.length === 0 && <p className="text-xs text-ink-500">No stock by warehouse to show.</p>}
          </div>
 
          <div className="card p-5 xl:col-span-1">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-ink-900">Stock Levels Overview</p>
              <SampleBadge />
            </div>
            <div className="h-48">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={stockLevelsByDay}>
                  <XAxis dataKey="day" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickLine={false} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="inStock" name="In Stock" stackId="s" fill="#4f46e5" />
                  <Bar dataKey="lowStock" name="Low Stock" stackId="s" fill="#f59e0b" />
                  <Bar dataKey="outOfStock" name="Out of Stock" stackId="s" fill="#f43f5e" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
 
          <div className="card p-5 xl:col-span-1">
            <div className="mb-2 flex items-center justify-between">
              <p className="text-sm font-semibold text-ink-900">Recent Activity</p>
              <SampleBadge />
            </div>
            <ul className="space-y-3">
              {recentActivity.map((a, i) => (
                <li key={i} className="flex items-center justify-between text-sm">
                  <span className={a.tone === 'warn' ? 'text-accent-amber' : 'text-ink-700'}>{a.label}</span>
                  <span className="shrink-0 text-xs text-ink-500">{a.time}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
 
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold text-ink-900">Low Stock Items</p>
            <p className="text-xs text-ink-500">Items at or below their minimum inventory level in SAP</p>
          </div>
          {lowStockLoading && <p className="p-6 text-center text-sm text-ink-500">Loading low stock items…</p>}
          {!lowStockLoading && (
            <DataTable
              columns={lowStockColumns}
              rows={lowStockItems}
              keyField={(r) => `${r.ItemCode}-${r.Warehouse}`}
              emptyMessage="No items are at or below their minimum inventory level."
            />
          )}
        </div>
 
        <div className="card p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-semibold text-ink-900">Inventory Items</p>
            <div className="flex items-center gap-2 rounded-xl border border-ink-300/50 bg-surface px-3 py-2">
              <Search size={16} className="text-ink-500" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search item code or name"
                className="w-56 bg-transparent text-sm outline-none placeholder:text-ink-500"
              />
            </div>
          </div>
          {inStockLoading && <p className="p-6 text-center text-sm text-ink-500">Loading item stock…</p>}
          {!inStockLoading && (
            <DataTable
              columns={columns}
              rows={filtered}
              keyField={(r) => r.ItemCode}
              emptyMessage="No items are currently in stock."
            />
          )}
        </div>
      </div>
    </div>
  );
}
 