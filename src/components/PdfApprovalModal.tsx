import React, { useEffect, useState } from 'react';
import { FileDown, Plus, Trash2, X } from 'lucide-react';
import { sanitizeReportApproval, type ReportApprovalOptions, type ReportSignatory } from '../domain/pdfReportData';
import { todayIsoDate } from '../utils/formatters';

interface PdfApprovalModalProps {
  open: boolean;
  reportTitle: string;
  reportSubtitle?: string;
  defaultCity?: string;
  busy?: boolean;
  busyLabel?: string;
  onCancel: () => void;
  onDownload: (approval: ReportApprovalOptions) => Promise<void> | void;
}

function makeEmptySignatory(index: number): ReportSignatory {
  return {
    id: `sig_${Date.now()}_${index}_${Math.random().toString(36).slice(2, 6)}`,
    name: '',
    role: '',
  };
}

export const PdfApprovalModal: React.FC<PdfApprovalModalProps> = ({
  open,
  reportTitle,
  reportSubtitle,
  defaultCity = '',
  busy = false,
  busyLabel = 'Menyiapkan PDF...',
  onCancel,
  onDownload,
}) => {
  const [city, setCity] = useState(defaultCity);
  const [dateIso, setDateIso] = useState(todayIsoDate());
  const [signatories, setSignatories] = useState<ReportSignatory[]>(() => [makeEmptySignatory(1)]);

  useEffect(() => {
    if (!open) return;
    setCity(defaultCity);
    setDateIso(todayIsoDate());
    setSignatories([makeEmptySignatory(1)]);
  }, [open, defaultCity]);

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

  const filledSignatories = sanitizeReportApproval({ city, dateIso, signatories }).signatories;

  const handleAddSignatory = () => {
    setSignatories((prev) => [...prev, makeEmptySignatory(prev.length + 1)]);
  };

  const handleRemoveSignatory = (id: string) => {
    setSignatories((prev) => (prev.length <= 1 ? [makeEmptySignatory(1)] : prev.filter((s) => s.id !== id)));
  };

  const handleChangeSignatory = (id: string, field: 'name' | 'role', value: string) => {
    setSignatories((prev) => prev.map((s) => (s.id === id ? { ...s, [field]: value } : s)));
  };

  const handleDownloadWithoutApproval = () => {
    void onDownload({ signatories: [] });
  };

  const handleDownloadWithApproval = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = sanitizeReportApproval({ city, dateIso, signatories });
    void onDownload(cleaned);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pdf-approval-title"
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/55 p-2.5 sm:p-4 overflow-y-auto"
      onClick={() => {
        if (!busy) onCancel();
      }}
    >
      <form
        onSubmit={handleDownloadWithApproval}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl my-auto max-h-[92dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xl"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-start justify-between gap-2 shrink-0">
          <div className="space-y-0.5 min-w-0">
            <h3 id="pdf-approval-title" className="text-base font-extrabold text-slate-900 dark:text-white tracking-tight">
              PENGESAHAN LAPORAN (Opsional)
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {reportTitle}
              {reportSubtitle ? ` · ${reportSubtitle}` : ''}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            aria-label="Tutup form pengesahan laporan"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3">
            Pengisian form ini <strong>bersifat opsional</strong>. Anda dapat langsung mengunduh PDF tanpa pengesahan (bagian{' '}
            <strong>PENGESAHAN LAPORAN</strong> tidak akan ditampilkan), atau menambahkan 1 hingga tak terbatas penandatangan di bawah ini.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pdf-approval-city" className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                Kota / Tempat (Opsional)
              </label>
              <input
                id="pdf-approval-city"
                type="text"
                maxLength={80}
                value={city}
                onChange={(e) => setCity(e.target.value)}
                placeholder="Contoh: Takengon / Temanggung"
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
            <div>
              <label htmlFor="pdf-approval-date" className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-200">
                Tanggal Pengesahan (Opsional)
              </label>
              <input
                id="pdf-approval-date"
                type="date"
                value={dateIso}
                onChange={(e) => setDateIso(e.target.value)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
              />
            </div>
          </div>

          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Daftar Penandatangan ({filledSignatories.length} terisi)
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={handleAddSignatory}
                className="min-h-[34px] px-3 py-1 rounded-lg border border-[#1B4332]/40 dark:border-emerald-700 text-[#1B4332] dark:text-emerald-300 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Tambah Penandatangan
              </button>
            </div>

            <div className="space-y-2">
              {signatories.map((sig, idx) => (
                <div
                  key={sig.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 flex flex-col sm:flex-row sm:items-end gap-2.5"
                >
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor={`sig-name-${sig.id}`}
                      className="block text-[11px] font-semibold mb-1 text-slate-600 dark:text-slate-300"
                    >
                      Nama Penandatangan #{idx + 1}
                    </label>
                    <input
                      id={`sig-name-${sig.id}`}
                      type="text"
                      maxLength={120}
                      value={sig.name}
                      onChange={(e) => handleChangeSignatory(sig.id, 'name', e.target.value)}
                      placeholder="Contoh: Dr. Budi Santoso"
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <label
                      htmlFor={`sig-role-${sig.id}`}
                      className="block text-[11px] font-semibold mb-1 text-slate-600 dark:text-slate-300"
                    >
                      Jabatan #{idx + 1}
                    </label>
                    <input
                      id={`sig-role-${sig.id}`}
                      type="text"
                      maxLength={120}
                      value={sig.role}
                      onChange={(e) => handleChangeSignatory(sig.id, 'role', e.target.value)}
                      placeholder="Contoh: Ketua Koperasi / Peneliti Utama"
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleRemoveSignatory(sig.id)}
                    aria-label={`Hapus penandatangan ${idx + 1}`}
                    title="Hapus baris penandatangan"
                    className="min-h-[38px] min-w-[38px] self-end flex items-center justify-center rounded-lg border border-red-200 dark:border-red-900 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-end gap-2 bg-slate-50/70 dark:bg-slate-950/40 shrink-0">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            Batal
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleDownloadWithoutApproval}
            className="min-h-[40px] px-3.5 py-2 rounded-lg border border-[#1B4332]/40 dark:border-emerald-700 text-[#1B4332] dark:text-emerald-300 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-60"
          >
            {busy ? busyLabel : 'Unduh Tanpa Pengesahan'}
          </button>
          <button
            type="submit"
            disabled={busy}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] disabled:opacity-60 flex items-center gap-1.5"
          >
            <FileDown className="w-3.5 h-3.5" aria-hidden="true" />
            {busy
              ? busyLabel
              : filledSignatories.length > 0
                ? `Unduh PDF (${filledSignatories.length} TTD)`
                : 'Unduh PDF'}
          </button>
        </div>
      </form>
    </div>
  );
};
