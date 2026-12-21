import React from 'react';
import { X } from 'lucide-react';

export default function Modal({ open, title, onClose, children, width = 'max-w-lg' }) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-sm">
      <div className={`flex max-h-[90vh] w-full flex-col overflow-hidden rounded-2xl border border-slate-300/70 bg-white shadow-panel ${width}`}>
        <div className="flex items-center justify-between gap-4 border-b border-slate-200 bg-slate-100/70 px-6 py-5">
          <h3 className="text-xl font-semibold">{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>
        <div className="overflow-y-auto px-6 py-6">{children}</div>
      </div>
    </div>
  );
}
