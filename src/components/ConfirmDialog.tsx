import React, { useEffect } from 'react';
import { AlertTriangle, X } from 'lucide-react';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: 'danger' | 'warning';
  busy?: boolean;
  reasonLabel?: string;
  reasonValue?: string;
  reasonPlaceholder?: string;
  reasonMaxLength?: number;
  onReasonChange?: (value: string) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = 'Hapus',
  cancelLabel = 'Batal',
  tone = 'danger',
  busy = false,
  reasonLabel,
  reasonValue = '',
  reasonPlaceholder,
  reasonMaxLength = 300,
  onReasonChange,
  onConfirm,
  onCancel,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onCancel();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const isWarning = tone === 'warning';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <AlertTriangle
              className={`w-4 h-4 shrink-0 ${
                isWarning ? 'text-amber-600 dark:text-amber-400' : 'text-red-600 dark:text-rose-400'
              }`}
              aria-hidden="true"
            />
            <h3
              id="confirm-dialog-title"
              className="text-sm sm:text-base font-bold text-slate-900 dark:text-white truncate"
            >
              {title}
            </h3>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Tutup dialog konfirmasi"
            className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 disabled:opacity-50"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3 text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
          <p>{description}</p>
          {onReasonChange && (
            <div className="space-y-1">
              <label htmlFor="confirm-dialog-reason" className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
                {reasonLabel || 'Alasan / Catatan untuk Anggota'}
              </label>
              <textarea
                id="confirm-dialog-reason"
                rows={3}
                maxLength={reasonMaxLength}
                disabled={busy}
                value={reasonValue}
                onChange={(e) => onReasonChange(e.target.value)}
                placeholder={reasonPlaceholder || 'Tuliskan alasan yang akan tampil di akun anggota...'}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs sm:text-sm text-slate-900 dark:text-white"
              />
              <p className="text-[11px] text-slate-400 dark:text-slate-500 text-right font-mono tabular-nums">
                {reasonValue.length} / {reasonMaxLength}
              </p>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50/70 dark:bg-slate-950/40">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`min-h-[40px] px-4 py-2 rounded-lg text-white text-xs font-bold disabled:opacity-60 ${
              isWarning
                ? 'bg-amber-700 hover:bg-amber-800'
                : 'bg-red-600 hover:bg-red-700'
            }`}
          >
            {busy ? 'Memproses...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
