import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({ page, pageSize, total, onPageChange, onPageSizeChange, pageSizeOptions = [15, 25, 50, 100] }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(Math.max(1, page), pages);
  const start = total === 0 ? 0 : (current - 1) * pageSize + 1;
  const end = Math.min(total, current * pageSize);

  const windowPages = [];
  const from = Math.max(1, current - 2);
  const to = Math.min(pages, current + 2);
  for (let p = from; p <= to; p++) windowPages.push(p);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 px-4 py-3 text-xs text-slate-400">
      <div className="flex items-center gap-3">
        <span>
          Showing <span className="font-semibold text-slate-200">{start}–{end}</span> of{' '}
          <span className="font-semibold text-slate-200">{total}</span>
        </span>
        {onPageSizeChange && (
          <select
            className="rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-xs text-slate-200"
            value={pageSize}
            onChange={(e) => onPageSizeChange(Number(e.target.value))}
            aria-label="Rows per page"
          >
            {pageSizeOptions.map((n) => <option key={n} value={n}>{n} / page</option>)}
          </select>
        )}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="btn-secondary !px-2 !py-1 text-xs"
          disabled={current <= 1}
          onClick={() => onPageChange(current - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>
        {from > 1 && (
          <>
            <button type="button" className="btn-secondary !px-2.5 !py-1 text-xs" onClick={() => onPageChange(1)}>1</button>
            {from > 2 && <span className="px-1 text-slate-500">…</span>}
          </>
        )}
        {windowPages.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPageChange(p)}
            className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition-colors ${
              p === current ? 'bg-blue-600 text-white' : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            {p}
          </button>
        ))}
        {to < pages && (
          <>
            {to < pages - 1 && <span className="px-1 text-slate-500">…</span>}
            <button type="button" className="btn-secondary !px-2.5 !py-1 text-xs" onClick={() => onPageChange(pages)}>{pages}</button>
          </>
        )}
        <button
          type="button"
          className="btn-secondary !px-2 !py-1 text-xs"
          disabled={current >= pages}
          onClick={() => onPageChange(current + 1)}
          aria-label="Next page"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
