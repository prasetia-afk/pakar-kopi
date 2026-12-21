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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-3 sm:p-4">
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#e7dfcf] bg-white dark:bg-slate-900 shadow-xl">
        <div className="flex items-center justify-between border-b border-[#efe7d8] bg-[#faf7f2] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#4a3222] text-white">
              <BookOpen className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-[#2f2118] truncate">
                Buku Panduan Saku Offline
              </h3>
              <p className="flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                <WifiOff className="h-3 w-3" />
                Tersedia tanpa sinyal di kebun
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup panduan"
            className="rounded-xl p-1.5 text-[#5a4635] hover:bg-[#ebe3d3] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="border-b border-[#efe7d8] px-4 py-3 space-y-2.5 sm:px-5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7c6855]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Cari SOP pangkas, naungan, fermentasi, semprot..."
              className="w-full rounded-xl border border-[#d9ceb8] bg-[#faf7f2] py-2 pl-9 pr-3 text-xs text-[#2f2118] focus:outline-none focus:ring-2 focus:ring-emerald-600/30"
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
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-[#e7dfcf] bg-white text-[#4d3c2e] hover:bg-[#faf7f2]'
                  }`}
                >
                  <span className="sm:hidden">{cat.shortLabel}</span>
                  <span className="hidden sm:inline">{cat.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {filteredSections.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#d9ceb8] bg-[#faf7f2] px-4 py-8 text-center text-xs text-[#6d5948]">
              Tidak ditemukan SOP dengan kata kunci tersebut.
            </div>
          ) : (
            filteredSections.map((sec) => (
              <article
                key={sec.id}
                className="rounded-xl border border-[#e7dfcf] bg-[#fcfaf6] p-4 space-y-2.5"
              >
                <div>
                  <h4 className="text-sm font-bold text-[#2f2118]">{sec.title}</h4>
                  <p className="text-xs text-[#6d5948]">{sec.subtitle}</p>
                  <span className="mt-1.5 inline-block rounded-lg bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-bold text-emerald-800">
                    Standar: {sec.targetSpec}
                  </span>
                </div>
                <ol className="list-decimal space-y-1.5 pl-4 text-xs text-[#3b2c20] leading-relaxed">
                  {sec.steps.map((step, i) => (
                    <li key={i}>{step}</li>
                  ))}
                </ol>
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
                  <strong>Catatan Lapangan:</strong> {sec.warningNote}
                </p>
              </article>
            ))
          )}

          {(activeCat === 'semprot' || query.toLowerCase().includes('semprot') || query.toLowerCase().includes('kalibrasi')) && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 space-y-3">
              <div className="flex items-center gap-2 text-emerald-900">
                <Calculator className="h-4 w-4" />
                <h4 className="text-sm font-bold">Kalkulator Kalibrasi Alat Semprot</h4>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                <div>
                  <label className="text-[10px] font-bold text-[#4d3c2e]">Tangki (L)</label>
                  <input
                    type="number"
                    step="0.5"
                    min="1"
                    value={tankLiters}
                    onChange={(e) => setTankLiters(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#d9ceb8] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-[#4d3c2e]">Lebar Nozel (m)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={nozzleWidthM}
                    onChange={(e) => setNozzleWidthM(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#d9ceb8] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-[#4d3c2e]">Jarak Uji (m)</label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    value={testDistanceM}
                    onChange={(e) => setTestDistanceM(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#d9ceb8] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[10px] font-bold text-[#4d3c2e]">Air Terpakai (L)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={usedWaterLiters}
                    onChange={(e) => setUsedWaterLiters(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#d9ceb8] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <label className="text-[10px] font-bold text-[#4d3c2e]">Luas Blok (ha)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    value={areaHa}
                    onChange={(e) => setAreaHa(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#d9ceb8] bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
              </div>
              {calibration && (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-lg bg-white border border-emerald-200 px-3 py-2">
                      <span className="block text-[10px] text-[#6d5948]">Luas Area Uji</span>
                      <strong className="text-[#2f2118]">{calibration.testAreaM2} m²</strong>
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200 px-3 py-2">
                      <span className="block text-[10px] text-[#6d5948]">Volume Semprot</span>
                      <strong className="text-emerald-800">
                        {formatNumber(calibration.volumeLitersPerHa, 0)} L/ha
                      </strong>
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200 px-3 py-2">
                      <span className="block text-[10px] text-[#6d5948]">Kebutuhan / ha</span>
                      <strong className="text-[#2f2118]">{calibration.tanksPerHa} tangki</strong>
                    </div>
                    <div className="rounded-lg bg-white border border-emerald-200 px-3 py-2">
                      <span className="block text-[10px] text-[#6d5948]">Total Blok Ini</span>
                      <strong className="text-[#2f2118]">
                        {calibration.tanksForBlock} tangki ({calibration.totalWaterForBlockLiters} L)
                      </strong>
                    </div>
                  </div>
                  <p className="text-[11px] font-semibold text-emerald-900">{calibration.advisory}</p>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
