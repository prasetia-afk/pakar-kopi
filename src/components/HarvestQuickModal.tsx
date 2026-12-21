import React from 'react';
import {
  ArrowRight,
  Check,
  Coffee,
  Droplets,
  Gauge,
  Leaf,
  ReceiptText,
  Scale,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import { SelectWithManual } from './SelectWithManual';
import { formatIdr, formatNumber, formatShortDate } from '../utils/formatters';
import { parseFlexibleDecimal, sanitizeDecimalDraft } from '../utils/numberInput';
import type { ThemeStyleId } from '../domain/themeEngine';
import type { convertCoffeeHarvest } from '../domain/harvestCashbookEngine';
import type { CoffeeBlock, HarvestLog, ProcessMethod } from '../types/coffee';

type HarvestConversionResult = ReturnType<typeof convertCoffeeHarvest>;

const PROCESS_CARDS: { value: ProcessMethod; label: string; short: string; hint: string }[] = [
  { value: 'full_washed', label: 'Full Washed (Cuci Penuh)', short: 'Full Washed', hint: 'Bersih & cerah' },
  { value: 'semi_washed', label: 'Semi Washed / Giling Basah', short: 'Giling Basah', hint: 'Body tebal' },
  { value: 'honey', label: 'Honey Process', short: 'Honey', hint: 'Manis seimbang' },
  { value: 'natural', label: 'Natural (Jemur Gelondong)', short: 'Natural', hint: 'Buah intens' },
];

const CHERRY_PRESETS_EMERALD = [100, 250, 500, 750, 1000];
const CHERRY_DELTAS_ATLAS = [25, 50, 100, 250, 500];
const RED_PCT_PRESETS = [85, 90, 95, 98, 100];

export interface HarvestQuickModalProps {
  open: boolean;
  themeStyle: ThemeStyleId;
  block: CoffeeBlock;
  editingHarvest: HarvestLog | null;
  isMandorView: boolean;
  hDate: string;
  hCherryKg: string;
  hRedPct: string;
  hProcess: ProcessMethod;
  hDefectPct: string;
  hMoisturePct: string;
  hPriceUnit: string;
  hPrice: string;
  hNotes: string;
  harvestError: string | null;
  savingHarvest: boolean;
  previewConv: HarvestConversionResult;
  onChangeDate: (v: string) => void;
  onChangeCherryKg: (v: string) => void;
  onChangeRedPct: (v: string) => void;
  onChangeProcess: (v: ProcessMethod) => void;
  onChangeDefectPct: (v: string) => void;
  onChangeMoisturePct: (v: string) => void;
  onChangePriceUnit: (v: string) => void;
  onChangePrice: (v: string) => void;
  onChangeNotes: (v: string) => void;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const HarvestQuickModal: React.FC<HarvestQuickModalProps> = ({
  open,
  themeStyle,
  block,
  editingHarvest,
  isMandorView,
  hDate,
  hCherryKg,
  hRedPct,
  hProcess,
  hDefectPct,
  hMoisturePct,
  hPriceUnit,
  hPrice,
  hNotes,
  harvestError,
  savingHarvest,
  previewConv,
  onChangeDate,
  onChangeCherryKg,
  onChangeRedPct,
  onChangeProcess,
  onChangeDefectPct,
  onChangeMoisturePct,
  onChangePriceUnit,
  onChangePrice,
  onChangeNotes,
  onClose,
  onSubmit,
}) => {
  if (!open) return null;

  const cherryNum = Math.max(0, parseFlexibleDecimal(hCherryKg) ?? 0);
  const redNum = Math.min(100, Math.max(0, parseFlexibleDecimal(hRedPct) ?? 0));
  const moistureNum = Math.max(0, parseFlexibleDecimal(hMoisturePct) ?? 12.5);
  const defectNum = Math.max(0, parseFlexibleDecimal(hDefectPct) ?? 0);
  const hsNum = previewConv.parchmentHsKg;
  const gbNum = previewConv.greenBeanKg;
  const rendemenPct = previewConv.effectiveRendemenPercent;

  const lotCodeDate = (hDate || '').replace(/-/g, '').slice(2) || '000000';
  const lotCode = `LOT-${block.blockName.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase() || 'KOP'}-${lotCodeDate}`;

  const addCherryDelta = (delta: number) => {
    const next = Math.max(0, Math.round((cherryNum + delta) * 10) / 10);
    onChangeCherryKg(String(next));
  };

  const moistureDeltaFromSni = Number((moistureNum - 12.5).toFixed(1));
  const moistureGaugePct = Math.min(100, Math.max(0, ((moistureNum - 10) / 6) * 100));
  const sniTickPct = ((12.5 - 10) / 6) * 100; // 41.67%

  const hsBarPct = cherryNum > 0 ? Math.min(100, Math.max(6, (hsNum / cherryNum) * 100)) : 0;
  const gbBarPct = cherryNum > 0 ? Math.min(100, Math.max(4, (gbNum / cherryNum) * 100)) : 0;

  const processOptions = PROCESS_CARDS.map((p) => ({ value: p.value, label: p.label }));
  const isCustomProcess = !PROCESS_CARDS.some((p) => p.value === hProcess);
  const activeProcessLabel =
    PROCESS_CARDS.find((p) => p.value === hProcess)?.short || String(hProcess || 'Proses Khusus');

  /* =========================================================================
     VARIANT 2: SANGRAI KLASIK — Tiket Buku Lot & Kartu Timbangan Artisan
     ========================================================================= */
  if (themeStyle === 'roastery') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="harv-modal-title"
        className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/60 p-2.5 sm:p-4 overflow-y-auto"
      >
        <form
          onSubmit={onSubmit}
          className="w-full max-w-4xl my-auto max-h-[92dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-2xl"
        >
          {/* Editorial Ticket Header */}
          <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-slate-50 dark:bg-slate-950">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-9 h-9 rounded-xl bg-[#1B4332] text-white flex items-center justify-center shrink-0">
                <ReceiptText className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h3 id="harv-modal-title" className="font-display text-base font-extrabold text-slate-900 dark:text-white truncate">
                    {editingHarvest ? 'Koreksi Tiket Lot Panen' : 'Catat Panen Kopi (<30 Detik)'}
                  </h3>
                  <span className="hidden sm:inline-block px-2 py-0.5 rounded-md border border-slate-300 dark:border-slate-700 font-mono text-[10px] font-bold text-[#1B4332] dark:text-emerald-300">
                    {lotCode}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  Kartu Timbangan Lot · {block.blockName}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup form catat panen"
              className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Split Ledger Body */}
          <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
            {/* Left: Numbered Intake Slip */}
            <div className="lg:col-span-7 p-4 sm:p-5 space-y-4">
              {harvestError && (
                <div role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                  {harvestError}
                </div>
              )}

              {/* Step 01 */}
              <div className="space-y-2.5 pb-3.5 border-b border-dashed border-slate-300 dark:border-slate-700">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B4332] dark:text-emerald-300">
                  01 · Tanggal &amp; Timbangan Cherry
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="harv-date" className="block text-xs font-semibold mb-1">Tanggal Panen</label>
                    <input
                      id="harv-date"
                      type="date"
                      required
                      value={hDate}
                      onChange={(e) => onChangeDate(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="harv-cherry" className="block text-xs font-semibold mb-1">Berat Cherry Segar (kg)</label>
                    <input
                      id="harv-cherry"
                      type="text"
                      inputMode="decimal"
                      required
                      value={hCherryKg}
                      onChange={(e) => onChangeCherryKg(sanitizeDecimalDraft(e.target.value))}
                      placeholder="500"
                      className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono font-bold tabular-nums"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 mr-1">Cepat:</span>
                  {CHERRY_PRESETS_EMERALD.map((kg) => (
                    <button
                      key={kg}
                      type="button"
                      onClick={() => onChangeCherryKg(String(kg))}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold transition-colors ${
                        cherryNum === kg
                          ? 'bg-[#1B4332] border-[#1B4332] text-white'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {kg} kg
                    </button>
                  ))}
                </div>
              </div>

              {/* Step 02 */}
              <div className="space-y-2.5 pb-3.5 border-b border-dashed border-slate-300 dark:border-slate-700">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B4332] dark:text-emerald-300">
                  02 · Mutu Petik &amp; Karakter Proses
                </p>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="harv-red" className="text-xs font-semibold">Petik Merah (%)</label>
                    <div className="flex items-center gap-1.5">
                      <input
                        id="harv-red"
                        type="text"
                        inputMode="decimal"
                        required
                        value={hRedPct}
                        onChange={(e) => onChangeRedPct(sanitizeDecimalDraft(e.target.value))}
                        className="w-16 min-h-[30px] px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs font-mono font-bold text-center tabular-nums"
                      />
                      <span className="text-xs font-mono text-slate-500">%</span>
                    </div>
                  </div>
                  <input
                    type="range"
                    min={60}
                    max={100}
                    step={0.5}
                    value={Math.min(100, Math.max(60, redNum))}
                    onChange={(e) => onChangeRedPct(e.target.value)}
                    aria-label="Geser persentase petik merah"
                    className="w-full accent-[#1B4332] cursor-pointer"
                  />
                  <div className="flex justify-between text-[10px] font-mono text-slate-400">
                    <span>60%</span>
                    <span>80%</span>
                    <span>90% Fine</span>
                    <span>95% Specialty</span>
                    <span>100%</span>
                  </div>
                </div>

                {/* Visual Process Cards */}
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold">Pilih Metode Pengolahan</p>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {PROCESS_CARDS.map((p) => {
                      const active = hProcess === p.value;
                      return (
                        <button
                          key={p.value}
                          type="button"
                          onClick={() => onChangeProcess(p.value)}
                          className={`p-2 rounded-lg border text-left transition-colors ${
                            active
                              ? 'bg-[#1B4332] border-[#1B4332] text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          <p className="text-[11px] font-bold leading-tight">{p.short}</p>
                          <p className={`text-[10px] mt-0.5 ${active ? 'text-white/80' : 'text-slate-500 dark:text-slate-400'}`}>
                            {p.hint}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                  <label htmlFor="harv-proc" className="block text-[11px] text-slate-500 dark:text-slate-400 pt-0.5">
                    Atau ketik proses khusus (mis. Wine / Anaerobic):
                  </label>
                  <SelectWithManual
                    id="harv-proc"
                    value={hProcess}
                    onChange={(v) => onChangeProcess(v as ProcessMethod)}
                    options={processOptions}
                    manualPlaceholder="Contoh: Anaerobic Natural / Wine Process"
                    maxLength={60}
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3 pt-1">
                  <div>
                    <label htmlFor="harv-moist" className="block text-xs font-semibold mb-1">Kadar Air GB (%)</label>
                    <input
                      id="harv-moist"
                      type="text"
                      inputMode="decimal"
                      value={hMoisturePct}
                      onChange={(e) => onChangeMoisturePct(sanitizeDecimalDraft(e.target.value))}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="harv-defect" className="block text-xs font-semibold mb-1">Cacat / Defect (%)</label>
                    <input
                      id="harv-defect"
                      type="text"
                      inputMode="decimal"
                      value={hDefectPct}
                      onChange={(e) => onChangeDefectPct(sanitizeDecimalDraft(e.target.value))}
                      className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono tabular-nums"
                    />
                  </div>
                </div>
              </div>

              {/* Step 03 */}
              <div className="space-y-2.5">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#1B4332] dark:text-emerald-300">
                  03 · {isMandorView ? 'Catatan Lot Lapangan' : 'Penetapan Harga & Catatan Lot'}
                </p>
                {!isMandorView && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="harv-unit" className="block text-xs font-semibold mb-1">Satuan Harga Jual</label>
                      <SelectWithManual
                        id="harv-unit"
                        value={hPriceUnit}
                        onChange={onChangePriceUnit}
                        options={[
                          { value: 'green_bean', label: 'Harga Green Bean (Rp/kg)' },
                          { value: 'parchment_hs', label: 'Harga Gabah / Parchment HS (Rp/kg)' },
                          { value: 'cherry', label: 'Harga Gelondong Merah (Rp/kg)' },
                        ]}
                        manualPlaceholder="Contoh: Rp/kg kopi asalan"
                        maxLength={40}
                        required
                      />
                    </div>
                    <div>
                      <label htmlFor="harv-price" className="block text-xs font-semibold mb-1">Harga Jual (Rp/kg)</label>
                      <input
                        id="harv-price"
                        type="text"
                        inputMode="decimal"
                        required
                        value={hPrice}
                        onChange={(e) => onChangePrice(sanitizeDecimalDraft(e.target.value))}
                        placeholder="105000"
                        className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm font-mono tabular-nums"
                      />
                    </div>
                  </div>
                )}
                <div>
                  <label htmlFor="harv-notes" className="block text-xs font-semibold mb-1">Catatan Fermentasi / Jemur (Opsional)</label>
                  <input
                    id="harv-notes"
                    type="text"
                    maxLength={500}
                    value={hNotes}
                    onChange={(e) => onChangeNotes(e.target.value)}
                    placeholder="Contoh: Fermentasi 18 jam, jemur para-para 11 hari"
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-sm"
                  />
                </div>
              </div>
            </div>

            {/* Right: Perforated Live Lot Receipt */}
            <aside className="lg:col-span-5 bg-slate-50 dark:bg-slate-950 border-t lg:border-t-0 lg:border-l border-dashed border-slate-300 dark:border-slate-700 p-4 sm:p-5 flex flex-col justify-between gap-4">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-dashed border-slate-300 dark:border-slate-700">
                  <div>
                    <p className="text-[10px] font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                      Arsip Buku Lot
                    </p>
                    <p className="font-display text-lg font-extrabold text-slate-900 dark:text-white leading-tight">
                      {lotCode}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      {hDate ? formatShortDate(hDate) : '-'} · {activeProcessLabel}
                    </p>
                  </div>
                  <div className="px-2.5 py-1.5 rounded-lg border-2 border-[#1B4332] dark:border-emerald-700 text-center -rotate-2 shrink-0">
                    <p className="text-[9px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                      Grade
                    </p>
                    <p className="text-[11px] font-extrabold text-[#1B4332] dark:text-emerald-300 leading-tight">
                      {previewConv.qualityTier.split(' ')[0]}
                    </p>
                  </div>
                </div>

                {/* Weight Cascade */}
                <div className="space-y-2 text-xs font-mono tabular-nums">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Cherry Segar</span>
                    <strong className="text-slate-900 dark:text-white">{formatNumber(cherryNum, 1)} kg</strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-500 dark:text-slate-400">Gabah (HS)</span>
                    <strong className="text-slate-900 dark:text-white">{formatNumber(hsNum, 1)} kg</strong>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-slate-800 text-sm">
                    <span className="font-display font-bold text-slate-900 dark:text-white">Green Bean 12,5%</span>
                    <strong className="text-[#1B4332] dark:text-emerald-300 font-extrabold">
                      {formatNumber(gbNum, 1)} kg
                    </strong>
                  </div>
                </div>

                {/* Live Yield Gauge */}
                <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-500 dark:text-slate-400">Rendemen Efektif</span>
                    <span className="font-mono font-bold text-[#1B4332] dark:text-emerald-300">{rendemenPct}%</span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-[#1B4332] transition-all duration-300"
                      style={{ width: `${Math.min(100, Math.max(4, rendemenPct * 4))}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                    <span>Mutu: {previewConv.qualityTier}</span>
                    <span>KA {moistureNum}% · Cacat {defectNum}%</span>
                  </div>
                </div>

                {!isMandorView && (
                  <div className="p-3.5 rounded-xl bg-[#1B4332] text-white space-y-0.5">
                    <p className="text-[10px] uppercase tracking-wider text-white/75 font-semibold">
                      Total Masuk Buku Kas
                    </p>
                    <p className="font-mono text-xl font-extrabold tabular-nums">
                      {formatIdr(previewConv.grossRevenueIdr)}
                    </p>
                    <p className="text-[10px] text-white/75 font-mono">
                      Basis harga: {hPriceUnit === 'green_bean' ? 'Green Bean' : hPriceUnit === 'parchment_hs' ? 'Gabah HS' : hPriceUnit === 'cherry' ? 'Cherry' : hPriceUnit}
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-col sm:flex-row gap-2 pt-3 border-t border-dashed border-slate-300 dark:border-slate-700">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-white dark:hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingHarvest}
                  className="flex-1 min-h-[40px] px-4 py-2 rounded-lg bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] disabled:opacity-60 flex items-center justify-center gap-1.5"
                >
                  <Check className="w-4 h-4" aria-hidden="true" />
                  <span>{savingHarvest ? 'Menyimpan...' : 'Stempel & Simpan Lot'}</span>
                </button>
              </div>
            </aside>
          </div>
        </form>
      </div>
    );
  }

  /* =========================================================================
     VARIANT 3: ATLAS LAB — Konsol Timbangan Digital & Telemetri Panen
     ========================================================================= */
  if (themeStyle === 'atlas') {
    const sniAligned = Math.abs(moistureDeltaFromSni) <= 0.5;
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="harv-modal-title"
        className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/65 p-2 sm:p-4 overflow-y-auto"
      >
        <form
          onSubmit={onSubmit}
          className="w-full max-w-4xl my-auto max-h-[92dvh] flex flex-col rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 overflow-hidden shadow-2xl"
        >
          {/* Telemetry Status Header */}
          <div className="px-3.5 sm:px-4 py-2.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 flex items-center justify-between gap-2 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              <span className="w-8 h-8 rounded-lg bg-[#1B4332] text-white flex items-center justify-center shrink-0">
                <Scale className="w-4 h-4" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h3 id="harv-modal-title" className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white truncate">
                  {editingHarvest ? 'Edit Entri Timbangan Lab' : 'Catat Panen Kopi (<30 Detik)'}
                </h3>
                <p className="text-[10px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  {lotCode} · {block.elevationMdpl} mdpl · Naungan {block.shadePercent ?? 30}%
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-md border font-mono text-[10px] font-bold ${
                  sniAligned
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700 dark:bg-emerald-950/40 dark:border-emerald-800 dark:text-emerald-300'
                    : 'bg-amber-50 border-amber-300 text-amber-800 dark:bg-amber-950/40 dark:border-amber-700 dark:text-amber-300'
                }`}
              >
                <Gauge className="w-3 h-3" aria-hidden="true" />
                SNI {moistureDeltaFromSni >= 0 ? `+${moistureDeltaFromSni}` : moistureDeltaFromSni}%
              </span>
              <button
                type="button"
                onClick={onClose}
                aria-label="Tutup form catat panen"
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* High-Density Split Telemetry Deck */}
          <div className="flex-1 overflow-y-auto grid grid-cols-1 lg:grid-cols-12">
            {/* Left Console: Inputs + Delta Pad + Visual Bar Chart */}
            <div className="lg:col-span-7 p-3.5 sm:p-4 space-y-3">
              {harvestError && (
                <div role="alert" className="p-2.5 rounded-lg border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                  {harvestError}
                </div>
              )}

              {/* Delta Tonnage Control */}
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                <div className="grid grid-cols-12 gap-2 items-end">
                  <div className="col-span-7">
                    <label htmlFor="harv-cherry" className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                      Input Cherry Segar (kg)
                    </label>
                    <input
                      id="harv-cherry"
                      type="text"
                      inputMode="decimal"
                      required
                      value={hCherryKg}
                      onChange={(e) => onChangeCherryKg(sanitizeDecimalDraft(e.target.value))}
                      className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-lg font-mono font-extrabold tabular-nums text-[#1B4332] dark:text-emerald-300"
                    />
                  </div>
                  <div className="col-span-5">
                    <label htmlFor="harv-date" className="block text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-1">
                      Tanggal
                    </label>
                    <input
                      id="harv-date"
                      type="date"
                      required
                      value={hDate}
                      onChange={(e) => onChangeDate(e.target.value)}
                      className="w-full min-h-[42px] px-2 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                    />
                  </div>
                </div>
                <div className="grid grid-cols-6 gap-1">
                  {CHERRY_DELTAS_ATLAS.map((delta) => (
                    <button
                      key={delta}
                      type="button"
                      onClick={() => addCherryDelta(delta)}
                      className="min-h-[30px] rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] font-mono font-bold hover:border-[#1B4332] hover:text-[#1B4332] dark:hover:text-emerald-300 transition-colors"
                    >
                      +{delta}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => onChangeCherryKg('0')}
                    className="min-h-[30px] rounded-md border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    Reset
                  </button>
                </div>
              </div>

              {/* Live Mass Ratio Chart */}
              <div className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold text-slate-700 dark:text-slate-200">Rasio Konversi Massa Real-Time</span>
                  <span className="font-mono font-bold text-[#1B4332] dark:text-emerald-300">
                    Rendemen {rendemenPct}%
                  </span>
                </div>
                <div className="space-y-1.5 font-mono text-[10px] tabular-nums">
                  <div className="flex items-center gap-2">
                    <span className="w-16 text-slate-500 dark:text-slate-400 shrink-0">Cherry</span>
                    <div className="flex-1 h-2.5 rounded-sm bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-rose-500/80" style={{ width: cherryNum > 0 ? '100%' : '0%' }} />
                    </div>
                    <span className="w-16 text-right font-bold">{formatNumber(cherryNum, 0)} kg</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-16 text-slate-500 dark:text-slate-400 shrink-0">Gabah HS</span>
                    <div className="flex-1 h-2.5 rounded-sm bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-amber-500/85 transition-all duration-300" style={{ width: `${hsBarPct}%` }} />
                    </div>
                    <span className="w-16 text-right font-bold">{formatNumber(hsNum, 1)} kg</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="w-16 text-slate-500 dark:text-slate-400 shrink-0">GB 12,5%</span>
                    <div className="flex-1 h-2.5 rounded-sm bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div className="h-full bg-[#1B4332] transition-all duration-300" style={{ width: `${gbBarPct}%` }} />
                    </div>
                    <span className="w-16 text-right font-bold text-[#1B4332] dark:text-emerald-300">
                      {formatNumber(gbNum, 1)} kg
                    </span>
                  </div>
                </div>
              </div>

              {/* Compact Precision Parameters */}
              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label htmlFor="harv-red" className="block text-[11px] font-semibold mb-1">Petik Merah (%)</label>
                  <input
                    id="harv-red"
                    type="text"
                    inputMode="decimal"
                    required
                    value={hRedPct}
                    onChange={(e) => onChangeRedPct(sanitizeDecimalDraft(e.target.value))}
                    className="w-full min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="harv-moist" className="block text-[11px] font-semibold mb-1">Kadar Air (%)</label>
                  <input
                    id="harv-moist"
                    type="text"
                    inputMode="decimal"
                    value={hMoisturePct}
                    onChange={(e) => onChangeMoisturePct(sanitizeDecimalDraft(e.target.value))}
                    className="w-full min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono font-bold tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="harv-defect" className="block text-[11px] font-semibold mb-1">Cacat (%)</label>
                  <input
                    id="harv-defect"
                    type="text"
                    inputMode="decimal"
                    value={hDefectPct}
                    onChange={(e) => onChangeDefectPct(sanitizeDecimalDraft(e.target.value))}
                    className="w-full min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono font-bold tabular-nums"
                  />
                </div>
              </div>

              {/* SNI Moisture Target Gauge */}
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 dark:text-slate-400">
                  <span>10% (Kering)</span>
                  <span className="font-bold text-[#1B4332] dark:text-emerald-300">Target SNI: 12,5%</span>
                  <span>16% (Basah)</span>
                </div>
                <div className="relative h-2 rounded-sm bg-slate-200 dark:bg-slate-800">
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-emerald-600 dark:bg-emerald-400 z-10"
                    style={{ left: `${sniTickPct}%` }}
                  />
                  <div
                    className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-slate-900 ${
                      sniAligned ? 'bg-[#1B4332]' : 'bg-amber-500'
                    }`}
                    style={{ left: `${moistureGaugePct}%` }}
                  />
                </div>
              </div>

              {!isMandorView && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-0.5">
                  <div>
                    <label htmlFor="harv-unit" className="block text-[11px] font-semibold mb-1">Satuan Harga</label>
                    <SelectWithManual
                      id="harv-unit"
                      value={hPriceUnit}
                      onChange={onChangePriceUnit}
                      options={[
                        { value: 'green_bean', label: 'Green Bean (Rp/kg)' },
                        { value: 'parchment_hs', label: 'Gabah HS (Rp/kg)' },
                        { value: 'cherry', label: 'Cherry Merah (Rp/kg)' },
                      ]}
                      manualPlaceholder="Contoh: kopi asalan"
                      maxLength={40}
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="harv-price" className="block text-[11px] font-semibold mb-1">Harga Jual (Rp/kg)</label>
                    <input
                      id="harv-price"
                      type="text"
                      inputMode="decimal"
                      required
                      value={hPrice}
                      onChange={(e) => onChangePrice(sanitizeDecimalDraft(e.target.value))}
                      className="w-full min-h-[38px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono font-bold tabular-nums"
                    />
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="harv-notes" className="block text-[11px] font-semibold mb-1">Catatan Lot (Opsional)</label>
                <input
                  id="harv-notes"
                  type="text"
                  maxLength={500}
                  value={hNotes}
                  onChange={(e) => onChangeNotes(e.target.value)}
                  placeholder="Contoh: Plot Utara · Fermentasi kering 16 jam"
                  className="w-full min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                />
              </div>
            </div>

            {/* Right Telemetry Matrix */}
            <aside className="lg:col-span-5 bg-slate-50 dark:bg-slate-950 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 p-3.5 sm:p-4 flex flex-col justify-between gap-3">
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Metode Proses
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {PROCESS_CARDS.map((p) => {
                      const active = hProcess === p.value;
                      return (
                        <button
                          key={p.value}
                          type="button"
                          onClick={() => onChangeProcess(p.value)}
                          className={`min-h-[32px] px-2 py-1 rounded-md border text-[11px] font-bold truncate transition-colors ${
                            active
                              ? 'bg-[#1B4332] border-[#1B4332] text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800'
                          }`}
                        >
                          {p.short}
                        </button>
                      );
                    })}
                  </div>
                  <label htmlFor="harv-proc" className="sr-only">Metode Pengolahan</label>
                  <SelectWithManual
                    id="harv-proc"
                    value={hProcess}
                    onChange={(v) => onChangeProcess(v as ProcessMethod)}
                    options={processOptions}
                    manualPlaceholder="Proses manual..."
                    maxLength={60}
                    required
                  />
                  {isCustomProcess && (
                    <p className="text-[10px] font-mono text-[#1B4332] dark:text-emerald-300">
                      Proses kustom aktif: {hProcess}
                    </p>
                  )}
                </div>

                {/* Matrix Readout Table */}
                <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-3 py-1.5 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Matriks Output Telemetri
                  </div>
                  <dl className="divide-y divide-slate-100 dark:divide-slate-800 text-xs font-mono tabular-nums">
                    <div className="px-3 py-1.5 flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Cherry</dt>
                      <dd className="font-bold text-slate-900 dark:text-white">{formatNumber(cherryNum, 1)} kg</dd>
                    </div>
                    <div className="px-3 py-1.5 flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Gabah (HS)</dt>
                      <dd className="font-bold text-slate-900 dark:text-white">{formatNumber(hsNum, 1)} kg</dd>
                    </div>
                    <div className="px-3 py-1.5 flex justify-between bg-emerald-50/60 dark:bg-emerald-950/30">
                      <dt className="font-bold text-[#1B4332] dark:text-emerald-300">Green Bean</dt>
                      <dd className="font-extrabold text-[#1B4332] dark:text-emerald-300">{formatNumber(gbNum, 1)} kg</dd>
                    </div>
                    <div className="px-3 py-1.5 flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Rendemen</dt>
                      <dd className="font-bold">{rendemenPct}%</dd>
                    </div>
                    <div className="px-3 py-1.5 flex justify-between">
                      <dt className="text-slate-500 dark:text-slate-400">Kelas Mutu</dt>
                      <dd className="font-bold">{previewConv.qualityTier}</dd>
                    </div>
                    {!isMandorView && (
                      <div className="px-3 py-2 flex justify-between items-center">
                        <dt className="text-slate-500 dark:text-slate-400">Omzet Kas</dt>
                        <dd className="text-sm font-extrabold text-[#1B4332] dark:text-emerald-300">
                          {formatIdr(previewConv.grossRevenueIdr)}
                        </dd>
                      </div>
                    )}
                  </dl>
                </div>
              </div>

              <div className="flex gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-white dark:hover:bg-slate-800"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={savingHarvest}
                  className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] disabled:opacity-60"
                >
                  {savingHarvest ? 'Menyimpan...' : 'Simpan Data Panen'}
                </button>
              </div>
            </aside>
          </div>
        </form>
      </div>
    );
  }

  /* =========================================================================
     VARIANT 1: KEBUN NUSANTARA (Default) — Alur Botani 3-Tahap Interaktif
     ========================================================================= */
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="harv-modal-title"
      className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/55 p-2.5 sm:p-4 overflow-y-auto"
    >
      <form
        onSubmit={onSubmit}
        className="w-full max-w-2xl my-auto max-h-[92dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xl"
      >
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0 bg-white dark:bg-slate-900">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-[#1B4332] dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Leaf className="w-4 h-4" aria-hidden="true" />
            </span>
            <div className="min-w-0">
              <h3 id="harv-modal-title" className="text-base font-bold text-slate-900 dark:text-white truncate">
                {editingHarvest ? 'Edit Catatan Panen Kopi' : 'Catat Panen Kopi (<30 Detik)'}
              </h3>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                Alur konversi visual · {block.blockName}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup form catat panen"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {harvestError && (
            <div role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
              {harvestError}
            </div>
          )}

          {/* Live 3-Stage Botanical Conversion Pipeline */}
          <div className="p-3 rounded-xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900">
            <div className="grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center gap-1.5 sm:gap-2 text-center">
              <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/70">
                <Coffee className="w-3.5 h-3.5 mx-auto text-rose-600 dark:text-rose-400" aria-hidden="true" />
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Cherry</p>
                <p className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatNumber(cherryNum, 0)} kg
                </p>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <div className="p-2 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-800/70">
                <Sun className="w-3.5 h-3.5 mx-auto text-amber-600 dark:text-amber-400" aria-hidden="true" />
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">Gabah HS</p>
                <p className="text-xs sm:text-sm font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                  {formatNumber(hsNum, 1)} kg
                </p>
              </div>
              <ArrowRight className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" aria-hidden="true" />
              <div className="p-2 rounded-lg bg-[#1B4332] text-white">
                <Sparkles className="w-3.5 h-3.5 mx-auto text-emerald-200" aria-hidden="true" />
                <p className="text-[10px] text-emerald-100 mt-0.5">GB 12,5%</p>
                <p className="text-xs sm:text-sm font-extrabold font-mono tabular-nums">
                  {formatNumber(gbNum, 1)} kg
                </p>
              </div>
            </div>
            <div className="mt-2 pt-2 border-t border-emerald-200/70 dark:border-emerald-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-emerald-900 dark:text-emerald-200">
              <span>Rendemen: <strong>{rendemenPct}%</strong> · Mutu: <strong>{previewConv.qualityTier}</strong></span>
              {!isMandorView && (
                <span>Masuk Kas: <strong>{formatIdr(previewConv.grossRevenueIdr)}</strong></span>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="harv-date" className="block text-xs font-semibold mb-1">Tanggal Panen</label>
              <input
                id="harv-date"
                type="date"
                required
                value={hDate}
                onChange={(e) => onChangeDate(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
              />
            </div>
            <div>
              <label htmlFor="harv-cherry" className="block text-xs font-semibold mb-1">Berat Cherry Segar (kg)</label>
              <input
                id="harv-cherry"
                type="text"
                inputMode="decimal"
                required
                value={hCherryKg}
                onChange={(e) => onChangeCherryKg(sanitizeDecimalDraft(e.target.value))}
                placeholder="Contoh: 500 atau 125,5"
                className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          {/* Quick Weight Preset Chips */}
          <div className="flex flex-wrap items-center gap-1.5 -mt-2">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">Pilih cepat:</span>
            {CHERRY_PRESETS_EMERALD.map((kg) => (
              <button
                key={kg}
                type="button"
                onClick={() => onChangeCherryKg(String(kg))}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-mono font-semibold transition-colors ${
                  cherryNum === kg
                    ? 'bg-[#1B4332] border-[#1B4332] text-white'
                    : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                }`}
              >
                {kg} kg
              </button>
            ))}
          </div>

          {/* Interactive Petik Merah Selector */}
          <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="harv-red" className="text-xs font-semibold flex items-center gap-1.5">
                <Droplets className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
                <span>Persentase Petik Merah (%)</span>
              </label>
              <input
                id="harv-red"
                type="text"
                inputMode="decimal"
                required
                value={hRedPct}
                onChange={(e) => onChangeRedPct(sanitizeDecimalDraft(e.target.value))}
                className="w-16 min-h-[32px] px-2 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-bold text-center tabular-nums"
              />
            </div>
            <input
              type="range"
              min={60}
              max={100}
              step={1}
              value={Math.min(100, Math.max(60, redNum))}
              onChange={(e) => onChangeRedPct(e.target.value)}
              aria-label="Slider persentase petik merah"
              className="w-full accent-[#1B4332] cursor-pointer"
            />
            <div className="flex flex-wrap gap-1.5">
              {RED_PCT_PRESETS.map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => onChangeRedPct(String(pct))}
                  className={`px-2 py-0.5 rounded-md border text-[11px] font-mono font-semibold ${
                    Math.round(redNum) === pct
                      ? 'bg-[#1B4332] border-[#1B4332] text-white'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                  }`}
                >
                  {pct}%
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="harv-proc" className="block text-xs font-semibold mb-1">Metode Pengolahan</label>
              <SelectWithManual
                id="harv-proc"
                value={hProcess}
                onChange={(v) => onChangeProcess(v as ProcessMethod)}
                options={processOptions}
                manualPlaceholder="Contoh: Anaerobic Natural / Wine Process"
                maxLength={60}
                required
              />
            </div>
            {!isMandorView && (
              <div>
                <label htmlFor="harv-unit" className="block text-xs font-semibold mb-1">Satuan Harga Jual</label>
                <SelectWithManual
                  id="harv-unit"
                  value={hPriceUnit}
                  onChange={onChangePriceUnit}
                  options={[
                    { value: 'green_bean', label: 'Harga Green Bean (Rp/kg)' },
                    { value: 'parchment_hs', label: 'Harga Gabah / Parchment HS (Rp/kg)' },
                    { value: 'cherry', label: 'Harga Gelondong Merah (Rp/kg)' },
                  ]}
                  manualPlaceholder="Contoh: Rp/kg kopi asalan"
                  manualHint="Untuk satuan manual, estimasi omzet memakai basis berat cherry segar."
                  maxLength={40}
                  required
                />
              </div>
            )}
            {!isMandorView && (
              <div>
                <label htmlFor="harv-price" className="block text-xs font-semibold mb-1">Harga Jual (Rp/kg)</label>
                <input
                  id="harv-price"
                  type="text"
                  inputMode="decimal"
                  required
                  value={hPrice}
                  onChange={(e) => onChangePrice(sanitizeDecimalDraft(e.target.value))}
                  placeholder="Contoh: 105000 atau 105000,5"
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
            )}
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label htmlFor="harv-moist" className="block text-xs font-semibold mb-1">Kadar Air (%)</label>
                <input
                  id="harv-moist"
                  type="text"
                  inputMode="decimal"
                  value={hMoisturePct}
                  onChange={(e) => onChangeMoisturePct(sanitizeDecimalDraft(e.target.value))}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="harv-defect" className="block text-xs font-semibold mb-1">Cacat (%)</label>
                <input
                  id="harv-defect"
                  type="text"
                  inputMode="decimal"
                  value={hDefectPct}
                  onChange={(e) => onChangeDefectPct(sanitizeDecimalDraft(e.target.value))}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                />
              </div>
            </div>
          </div>

          <div>
            <label htmlFor="harv-notes" className="block text-xs font-semibold mb-1">Catatan Lot / Penjemuran (Opsional)</label>
            <input
              id="harv-notes"
              type="text"
              maxLength={500}
              value={hNotes}
              onChange={(e) => onChangeNotes(e.target.value)}
              placeholder="Contoh: Lot #2 fermentasi 18 jam, jemur para-para 11 hari"
              className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
            />
          </div>
        </div>

        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 shrink-0 bg-white dark:bg-slate-900">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
          >
            Batal
          </button>
          <button
            type="submit"
            disabled={savingHarvest}
            className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] disabled:opacity-60"
          >
            {savingHarvest ? 'Menyimpan...' : 'Simpan Panen & Masuk Kas'}
          </button>
        </div>
      </form>
    </div>
  );
};
