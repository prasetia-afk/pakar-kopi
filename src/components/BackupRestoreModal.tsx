import React, { useEffect } from 'react';
import { CloudUpload, HardDriveDownload, X } from 'lucide-react';
import type { ValidatedBackup } from '../domain/backupEngine';
import { formatShortDate } from '../utils/formatters';

interface BackupRestoreModalProps {
  backup: ValidatedBackup | null;
  isCloudMode: boolean;
  isOnline: boolean;
  busy?: boolean;
  progressText?: string | null;
  onCancel: () => void;
  onRestoreLocal: (backup: ValidatedBackup) => void;
  onMergeToCloud: (backup: ValidatedBackup) => Promise<void>;
}

export const BackupRestoreModal: React.FC<BackupRestoreModalProps> = ({
  backup,
  isCloudMode,
  isOnline,
  busy = false,
  progressText,
  onCancel,
  onRestoreLocal,
  onMergeToCloud,
}) => {
  useEffect(() => {
    if (!backup) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [backup, busy, onCancel]);

  if (!backup) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="backup-restore-title"
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/55 p-3 sm:p-4 overflow-y-auto"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg my-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xl"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
          <h3 id="backup-restore-title" className="text-base font-bold text-slate-900 dark:text-white">
            Pulihkan Cadangan Data (.json)
          </h3>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Tutup dialog pemulihan cadangan"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-3.5 text-xs">
          <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
            File cadangan berhasil dibaca
            {backup.exportedAt ? ` (dicadangkan ${formatShortDate(backup.exportedAt)})` : ''}. Pilih cara pemulihan yang diinginkan:
          </p>

          <div className="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-center font-mono tabular-nums">
            <div>
              <p className="text-lg font-extrabold text-[#1B4332] dark:text-emerald-300">{backup.counts.blocks}</p>
              <p className="text-[11px] font-sans text-slate-500">Blok Kebun</p>
            </div>
            <div>
              <p className="text-lg font-extrabold text-slate-900 dark:text-white">{backup.counts.harvests}</p>
              <p className="text-[11px] font-sans text-slate-500">Panen</p>
            </div>
            <div>
              <p className="text-lg font-extrabold text-slate-900 dark:text-white">{backup.counts.cashbook}</p>
              <p className="text-[11px] font-sans text-slate-500">Buku Kas</p>
            </div>
            <div>
              <p className="text-lg font-extrabold text-slate-900 dark:text-white">{backup.counts.fertilizations}</p>
              <p className="text-[11px] font-sans text-slate-500">Pemupukan</p>
            </div>
            <div>
              <p className="text-lg font-extrabold text-slate-900 dark:text-white">{backup.counts.fieldLogs}</p>
              <p className="text-[11px] font-sans text-slate-500">Field Log</p>
            </div>
            <div>
              <p className="text-lg font-extrabold text-slate-900 dark:text-white">{backup.counts.hotspots}</p>
              <p className="text-[11px] font-sans text-slate-500">Hotspot</p>
            </div>
          </div>

          {isCloudMode && (
            <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 leading-relaxed">
              <strong>Mode Cloud aktif:</strong> Pilihan <em>Pratinjau Lokal</em> membuka data tanpa menyentuh Cloud. Pilihan{' '}
              <em>Gabungkan ke Akun Cloud</em> akan mengunggah/memperbarui catatan ke akun Anda ({backup.counts.totalRecords} item) tanpa menghapus data Cloud lainnya.
            </div>
          )}

          {progressText && (
            <p role="status" className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 font-semibold">
              {progressText}
            </p>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap justify-end gap-2 bg-slate-50/70 dark:bg-slate-950/40">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => onRestoreLocal(backup)}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
          >
            <HardDriveDownload className="w-3.5 h-3.5" aria-hidden="true" />
            {isCloudMode ? 'Buka sebagai Pratinjau Lokal' : 'Pulihkan Data'}
          </button>
          {isCloudMode && (
            <button
              type="button"
              disabled={busy || !isOnline}
              onClick={() => void onMergeToCloud(backup)}
              className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] disabled:opacity-60 flex items-center gap-1.5"
            >
              <CloudUpload className="w-3.5 h-3.5" aria-hidden="true" />
              {busy ? 'Menggabungkan...' : isOnline ? 'Gabungkan ke Akun Cloud' : 'Perlu Online untuk Cloud'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
