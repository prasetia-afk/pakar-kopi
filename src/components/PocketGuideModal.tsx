import React, { useMemo, useState } from 'react';
import { BookOpen, Calculator, Search, WifiOff, X } from 'lucide-react';
import {
  POCKET_GUIDE_CATEGORIES,
  POCKET_GUIDE_SECTIONS,
  calculateSprayerCalibration,
  type PocketGuideCategory,
} from '../data/pocketGuideData';
import { formatNumber } from '../utils/formatters';

interface PocketGuideModalProps {
  open: boolean;
  onClose: () => void;
  defaultAreaHa?: number;
}

export const PocketGuideModal: React.FC<PocketGuideModalProps> = ({
  open,
  onClose,
  defaultAreaHa = 1,
}) => {
  const [activeCat, setActiveCat] = useState<PocketGuideCategory>('pangkas');
  const [query, setQuery] = useState('');

  // Sprayer calibration inputs
  const [tankLiters, setTankLiters] = useState('16');
  const [nozzleWidthM, setNozzleWidthM] = useState('1.5');
  const [testDistanceM, setTestDistanceM] = useState('20');
  const [usedWaterLiters, setUsedWaterLiters] = useState('1.5');
  const [areaHa, setAreaHa] = useState(String(defaultAreaHa > 0 ? defaultAreaHa : 1));

  const filteredSections = useMemo(() => {
    const q = query.trim().toLowerCase();
    return POCKET_GUIDE_SECTIONS.filter((sec) => {
      if (q) {
        const hay = `${sec.title} ${sec.subtitle} ${sec.targetSpec} ${sec.steps.join(' ')} ${sec.warningNote}`.toLowerCase();
        return hay.includes(q);
      }
      return sec.category === activeCat;
    });
  }, [activeCat, query]);

  const calibration = useMemo(
    () =>
      calculateSprayerCalibration({
        tankLiters: Number(tankLiters),
        nozzleWidthM: Number(nozzleWidthM),
        testDistanceM: Number(testDistanceM),
        usedWaterLiters: Number(usedWaterLiters),
        areaHa: Number(areaHa),
      }),
    [areaHa, nozzleWidthM, tankLiters, testDistanceM, usedWaterLiters]
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-[2px] p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pocket-guide-title"
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#e7dfcf] dark:border-slate-700/90 bg-white dark:bg-[#111820] text-[#2f2118] dark:text-slate-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#efe7d8] dark:border-slate-700/80 bg-[#faf7f2] dark:bg-[#18222d] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#4a3222] dark:bg-emerald-800 text-white">
              <BookOpen className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h3
                id="pocket-guide-title"
                className="text-sm font-bold text-[#2f2118] dark:text-slate-50 truncate"
              >
                Buku Panduan Saku Offline
              </h3>
              <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <WifiOff className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Tersedia tanpa sinyal di kebun</span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="rounded-xl p-2 text-[#5a4635] dark:text-slate-300 hover:bg-[#ebe3d3] dark:hover:bg-slate-700/70 transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Search & Category Tabs */}
        <div className="border-b border-[#efe7d8] dark:border-slate-700/80 bg-white dark:bg-[#111820] px-4 py-3 space-y-2.5 sm:px-5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7c6855] dark:text-slate-400"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari SOP pangkas, naungan, fermentasi, semprot..."
              className="w-full rounded-xl border border-[#d9ceb8] dark:border-slate-600 bg-[#faf7f2] dark:bg-[#1a2430] py-2 pl-9 pr-3 text-xs text-[#2f2118] dark:text-slate-100 placeholder:text-[#8a7560] dark:placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/40 dark:focus:ring-emerald-400/40"
            />
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {POCKET_GUIDE_CATEGORIES.map((cat) => {
              const active = !query.trim() && activeCat === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setActiveCat(cat.id);
                  }}
                  className={`rounded-xl border px-2 py-2 text-[11px] font-bold transition-colors cursor-pointer ${
                    active
                      ? 'border-emerald-700 bg-emerald-700 text-white dark:border-emerald-500 dark:bg-emerald-600 dark:text-white'
                      : 'border-[#e7dfcf] dark:border-slate-700 bg-white dark:bg-[#1a2430] text-[#4d3c2e] dark:text-slate-200 hover:bg-[#faf7f2] dark:hover:bg-slate-700/70'
                  }`}
                >
                  <span className="sm:hidden">{cat.shortLabel}</span>
                  <span className="hidden sm:inline">{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-white dark:bg-[#111820]">
          {filteredSections.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#d9ceb8] dark:border-slate-700 bg-[#faf7f2] dark:bg-[#18222d] px-4 py-8 text-center text-xs text-[#6d5948] dark:text-slate-300">
              Tidak ditemukan SOP dengan kata kunci tersebut.
            </div>
          ) : (
            filteredSections.map((sec) => (
              <article
                key={sec.id}
                className="rounded-xl border border-[#e7dfcf] dark:border-slate-700/90 bg-[#fcfaf6] dark:bg-[#18222d] p-4 space-y-2.5"
              >
                <div className="space-y-1">
                  <h4 className="text-sm font-bold text-[#2f2118] dark:text-slate-50">
                    {sec.title}
                  </h4>
                  <p className="text-xs text-[#6d5948] dark:text-slate-300">
                    {sec.subtitle}
                  </p>
                  <p className="pt-0.5 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                    Standar: {sec.targetSpec}
                  </p>
                </div>
                <ol className="list-decimal space-y-1.5 pl-4 text-xs text-[#3b2c20] dark:text-slate-200 leading-relaxed">
                  {sec.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                <p className="rounded-lg border border-amber-200 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 leading-relaxed">
                  <strong>Catatan Lapangan:</strong> {sec.warningNote}
                </p>
              </article>
            ))
          )}

          {(activeCat === 'semprot' ||
            query.toLowerCase().includes('semprot') ||
            query.toLowerCase().includes('kalibrasi')) && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-emerald-50/50 dark:bg-emerald-950/25 p-4 space-y-3">
              <div className="flex items-center gap-2 text-emerald-900 dark:text-emerald-300">
                <Calculator className="h-4 w-4 shrink-0" aria-hidden="true" />
                <h4 className="text-sm font-bold">Kalkulator Kalibrasi Alat Semprot</h4>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div>
                  <label className="block text-[10px] font-bold text-[#4d3c2e] dark:text-slate-300">
                    Tangki (L)
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={tankLiters}
                    onChange={(e) => setTankLiters(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#d9ceb8] dark:border-slate-600 bg-white dark:bg-[#111820] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#2f2118] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#4d3c2e] dark:text-slate-300">
                    Lebar Nozel (m)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={nozzleWidthM}
                    onChange={(e) => setNozzleWidthM(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#d9ceb8] dark:border-slate-600 bg-white dark:bg-[#111820] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#2f2118] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#4d3c2e] dark:text-slate-300">
                    Jarak Uji (m)
                  </label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    value={testDistanceM}
                    onChange={(e) => setTestDistanceM(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#d9ceb8] dark:border-slate-600 bg-white dark:bg-[#111820] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#2f2118] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-[#4d3c2e] dark:text-slate-300">
                    Air Terpakai (L)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={usedWaterLiters}
                    onChange={(e) => setUsedWaterLiters(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#d9ceb8] dark:border-slate-600 bg-white dark:bg-[#111820] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#2f2118] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="block text-[10px] font-bold text-[#4d3c2e] dark:text-slate-300">
                    Luas Blok (ha)
                  </label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={areaHa}
                    onChange={(e) => setAreaHa(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#d9ceb8] dark:border-slate-600 bg-white dark:bg-[#111820] px-2.5 py-1.5 text-xs font-mono tabular-nums text-[#2f2118] dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                  />
                </div>
              </div>
              {calibration && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-lg bg-white dark:bg-[#111820] border border-emerald-200 dark:border-emerald-800/70 px-3 py-2">
                      <span className="block text-[10px] text-[#6d5948] dark:text-slate-400">
                        Luas Area Uji
                      </span>
                      <strong className="font-mono tabular-nums text-[#2f2118] dark:text-slate-100">
                        {calibration.testAreaM2} m²
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-[#111820] border border-emerald-200 dark:border-emerald-800/70 px-3 py-2">
                      <span className="block text-[10px] text-[#6d5948] dark:text-slate-400">
                        Volume Semprot
                      </span>
                      <strong className="font-mono tabular-nums text-emerald-800 dark:text-emerald-300">
                        {formatNumber(calibration.volumeLitersPerHa, 0)} L/ha
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-[#111820] border border-emerald-200 dark:border-emerald-800/70 px-3 py-2">
                      <span className="block text-[10px] text-[#6d5948] dark:text-slate-400">
                        Kebutuhan / ha
                      </span>
                      <strong className="font-mono tabular-nums text-[#2f2118] dark:text-slate-100">
                        {calibration.tanksPerHa} tangki
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white dark:bg-[#111820] border border-emerald-200 dark:border-emerald-800/70 px-3 py-2">
                      <span className="block text-[10px] text-[#6d5948] dark:text-slate-400">
                        Total Blok Ini
                      </span>
                      <strong className="font-mono tabular-nums text-[11px] sm:text-xs text-[#2f2118] dark:text-slate-100">
                        {calibration.tanksForBlock} tangki{' '}
                        <span className="whitespace-nowrap">
                          ({calibration.totalWaterForBlockLiters}&nbsp;L)
                        </span>
                      </strong>
                    </div>
                  </div>
                  <p className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-300 leading-relaxed">
                    {calibration.advisory}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
