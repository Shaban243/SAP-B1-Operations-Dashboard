import type { ReactNode } from 'react';

export interface Column<T> {
  header: string;
  render: (row: T) => ReactNode;
  className?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  keyField: (row: T) => string;
  emptyMessage?: string;
}

export default function DataTable<T>({ columns, rows, keyField, emptyMessage }: DataTableProps<T>) {
  if (!rows.length) {
    return (
      <div className="rounded-xl border border-dashed border-ink-300/60 p-8 text-center text-sm text-ink-500">
        {emptyMessage ?? 'No records to show.'}
      </div>
    );
  }

  return (
    <div className="thin-scroll overflow-x-auto">
      <table className="w-full min-w-[640px] text-left text-sm">
        <thead>
          <tr className="border-b border-ink-300/40 text-xs uppercase tracking-wide text-ink-500">
            {columns.map((col) => (
              <th key={col.header} className="px-3 py-3 font-medium">
                {col.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={keyField(row)} className="border-b border-ink-300/20 last:border-0 hover:bg-surface-muted">
              {columns.map((col) => (
                <td key={col.header} className={`px-3 py-3 ${col.className ?? ''}`}>
                  {col.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
