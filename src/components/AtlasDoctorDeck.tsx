import React from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Expand,
  Loader2,
  Lock,
  Unlock,
  X,
} from 'lucide-react';
import type {
  CoffeeDeficiencyItem,
  CoffeeOptItem,
} from '../domain/coffeeDoctorEngine';

interface AtlasOptDeckProps {
  opts: CoffeeOptItem[];
  activeOpt: CoffeeOptItem;
  optFilter: 'all' | 'hama' | 'penyakit';
  onFilterChange: (f: 'all' | 'hama' | 'penyakit') => void;
  onSelectOpt: (id: string) => void;
}

const riskMeta = (level: CoffeeOptItem['severityPotential']) => {
  if (level === 'Tinggi') {
    return { glyph: '▲', label: 'Tinggi', cls: 'text-rose-200' };
  }
  if (level === 'Sedang') {
    return { glyph: '◆', label: 'Sedang', cls: 'text-amber-200' };
  }
  return { glyph: '●', label: 'Rendah', cls: 'text-sky-200' };
};

export const AtlasOptCardDeck: React.FC<AtlasOptDeckProps> = ({
  opts,
  activeOpt,
  optFilter,
  onFilterChange,
  onSelectOpt,
}) => {
  return (
    <section
      aria-label="Katalog visual hama dan penyakit kopi"
      className="space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2.5 min-w-0">
          <h2 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            Kartu Spesimen OPT
          </h2>
          <span className="font-mono tabular-nums text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            {opts.length} entri · pilih untuk bedah gejala
          </span>
        </div>

        <div
          role="group"
          aria-label="Filter kategori OPT"
          className="inline-flex items-center gap-0.5 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 border border-slate-300/70 dark:border-slate-700"
        >
          {(['all', 'hama', 'penyakit'] as const).map((f) => {
            const active = optFilter === f;
            return (
              <button
                key={f}
                type="button"
                onClick={() => onFilterChange(f)}
                className={`px-3 py-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap ${
                  active
                    ? 'bg-[#0C4A5E] dark:bg-[#38BDF8] text-white dark:text-[#081217]'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {f === 'all' ? 'Semua' : f === 'hama' ? 'Hama' : 'Penyakit'}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {opts.map((opt, idx) => {
          const isActive = opt.id === activeOpt.id;
          const risk = riskMeta(opt.severityPotential);
          const indexLabel = String(idx + 1).padStart(2, '0');
          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelectOpt(opt.id)}
              aria-pressed={isActive}
              className={`group relative rounded-lg overflow-hidden text-left border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] dark:focus-visible:ring-[#38BDF8] ${
                isActive
                  ? 'border-[#0C4A5E] dark:border-[#38BDF8] bg-white dark:bg-[#0F1E26] -translate-y-0.5 shadow-[3px_3px_0_#0C4A5E] dark:shadow-[3px_3px_0_#38BDF8]'
                  : 'border-slate-300/80 dark:border-[#1E3440] bg-white dark:bg-[#0F1E26] hover:-translate-y-0.5 hover:border-[#0284C7]/60 dark:hover:border-[#38BDF8]/60'
              }`}
            >
              <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900">
                <img
                  src={opt.imageUrl}
                  alt={opt.name}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-slate-950/40" />

                <div className="absolute top-2 inset-x-2.5 flex items-center justify-between gap-1 text-[10px] font-mono tabular-nums">
                  <span className="font-bold text-white/95 tracking-wide">
                    {indexLabel}
                  </span>
                  <span className={`font-semibold ${risk.cls}`}>
                    {risk.glyph} {risk.label}
                  </span>
                </div>

                <div className="absolute bottom-2 inset-x-2.5">
                  <p className="text-[10px] text-sky-200/95 truncate">
                    {opt.category === 'hama' ? 'Hama' : 'Penyakit'} · {opt.zoneLabel}
                  </p>
                </div>
              </div>

              <div className="p-2.5 space-y-0.5">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight line-clamp-1">
                  {opt.name}
                </p>
                <p className="text-[11px] italic text-slate-500 dark:text-[#8CB0C2] truncate">
                  {opt.latinName}
                </p>
              </div>
              {isActive && (
                <div
                  aria-hidden="true"
                  className="h-0.5 w-full bg-[#0C4A5E] dark:bg-[#38BDF8]"
                />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};

interface AtlasHaraDeckProps {
  defs: CoffeeDeficiencyItem[];
  activeDef: CoffeeDeficiencyItem;
  zoneFilterDef: 'all' | 'daun_tua' | 'daun_muda' | 'pucuk_ranting';
  onZoneChange: (z: 'all' | 'daun_tua' | 'daun_muda' | 'pucuk_ranting') => void;
  onSelectDef: (id: string) => void;
}

const ZONE_OPTIONS: Array<{ id: 'all' | 'daun_tua' | 'daun_muda' | 'pucuk_ranting'; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'daun_tua', label: 'Daun Tua' },
  { id: 'daun_muda', label: 'Daun Muda' },
  { id: 'pucuk_ranting', label: 'Pucuk & Bunga' },
];

export const AtlasHaraCardDeck: React.FC<AtlasHaraDeckProps> = ({
  defs,
  activeDef,
  zoneFilterDef,
  onZoneChange,
  onSelectDef,
}) => {
  return (
    <section
      aria-label="Tabel visual kartu unsur hara kopi"
      className="space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2.5 min-w-0">
          <h2 className="text-sm sm:text-base font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap">
            Kartu Elemen Hara
          </h2>
          <span className="font-mono tabular-nums text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">
            {defs.length} unsur esensial · ketuk untuk inspeksi
          </span>
        </div>

        <div
          role="group"
          aria-label="Filter zona daun kopi"
          className="flex flex-wrap items-center gap-0.5 p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-800/80 border border-slate-300/70 dark:border-slate-700"
        >
          {ZONE_OPTIONS.map((z) => {
            const active = zoneFilterDef === z.id;
            return (
              <button
                key={z.id}
                type="button"
                onClick={() => onZoneChange(z.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold transition-all whitespace-nowrap ${
                  active
                    ? 'bg-[#0C4A5E] dark:bg-[#38BDF8] text-white dark:text-[#081217]'
                    : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {z.label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {defs.map((def, idx) => {
          const isActive = def.id === activeDef.id;
          const indexLabel = String(idx + 1).padStart(2, '0');
          return (
            <button
              key={def.id}
              type="button"
              onClick={() => onSelectDef(def.id)}
              aria-pressed={isActive}
              className={`group relative rounded-lg overflow-hidden text-left border transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7] dark:focus-visible:ring-[#38BDF8] ${
                isActive
                  ? 'border-[#0C4A5E] dark:border-[#38BDF8] bg-white dark:bg-[#0F1E26] -translate-y-0.5 shadow-[3px_3px_0_#0C4A5E] dark:shadow-[3px_3px_0_#38BDF8]'
                  : 'border-slate-300/80 dark:border-[#1E3440] bg-white dark:bg-[#0F1E26] hover:-translate-y-0.5 hover:border-[#0284C7]/60 dark:hover:border-[#38BDF8]/60'
              }`}
            >
              <div className="relative aspect-[16/10] w-full overflow-hidden bg-slate-900">
                <img
                  src={def.imageUrl}
                  alt={def.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-slate-950/35" />
                <span className="absolute top-2 right-2.5 font-mono tabular-nums text-[10px] font-bold text-white/90">
                  {indexLabel}
                </span>
                <div className="absolute bottom-2 left-2.5 flex items-end gap-2">
                  <span
                    className="min-w-[2.1rem] h-8 px-1.5 rounded-md flex items-center justify-center text-white font-mono font-extrabold text-base tracking-tight border border-white/25"
                    style={{ backgroundColor: def.accentColor }}
                  >
                    {def.symbol}
                  </span>
                </div>
              </div>

              <div className="p-2.5 space-y-0.5">
                <p className="text-xs font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">
                  {def.nutrient}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-[#8CB0C2] truncate">
                  {def.zoneLabel}
                </p>
              </div>
              <div
                aria-hidden="true"
                className="h-1 w-full transition-opacity"
                style={{
                  backgroundColor: def.accentColor,
                  opacity: isActive ? 1 : 0.45,
                }}
              />
            </button>
          );
        })}
      </div>
    </section>
  );
};

interface AtlasEvidenceBarProps {
  score: number;
  threshold?: number;
  unlocked?: boolean;
  label: string;
}

export const AtlasEvidenceMeter: React.FC<AtlasEvidenceBarProps> = ({
  score,
  threshold,
  unlocked = false,
  label,
}) => {
  const clamped = Math.max(0, Math.min(100, score));
  const toneClass =
    threshold !== undefined
      ? unlocked
        ? 'bg-emerald-600 dark:bg-emerald-400'
        : 'bg-amber-500 dark:bg-amber-400'
      : 'bg-[#0C4A5E] dark:bg-[#38BDF8]';

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          {threshold !== undefined &&
            (unlocked ? (
              <Unlock className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            ))}
          {label}
        </span>
        <span className="font-mono tabular-nums text-sm font-extrabold text-[#0C4A5E] dark:text-[#38BDF8]">
          {clamped}%
        </span>
      </div>
      <div className="relative h-2.5 w-full rounded-sm bg-slate-200 dark:bg-slate-800 overflow-hidden">
        <div
          className={`h-full transition-all duration-200 ${toneClass}`}
          style={{ width: `${clamped}%` }}
        />
        {threshold !== undefined && (
          <div
            aria-hidden="true"
            title={`Ambang ${threshold}%`}
            className="absolute inset-y-0 w-0.5 bg-slate-900/70 dark:bg-white/80"
            style={{ left: `${threshold}%` }}
          />
        )}
      </div>
      {threshold !== undefined && (
        <div className="relative h-4 text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          <span className="absolute left-0">0%</span>
          <span
            className="absolute -translate-x-1/2 font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap"
            style={{ left: `${threshold}%` }}
          >
            Ambang {threshold}%
          </span>
          <span className="absolute right-0">100%</span>
        </div>
      )}
    </div>
  );
};

interface AtlasChecklistTileProps {
  label: string;
  weight: number;
  checked: boolean;
  onToggle: () => void;
}

export const AtlasChecklistTile: React.FC<AtlasChecklistTileProps> = ({
  label,
  weight,
  checked,
  onToggle,
}) => (
  <label
    className={`flex items-start gap-2.5 p-2.5 rounded-lg border cursor-pointer transition-all text-xs ${
      checked
        ? 'border-[#0C4A5E] dark:border-[#38BDF8] bg-sky-50/80 dark:bg-sky-950/35 text-slate-900 dark:text-white'
        : 'border-slate-200 dark:border-[#1E3440] bg-white dark:bg-[#0B161D] hover:border-slate-400 dark:hover:border-slate-600 text-slate-700 dark:text-slate-200'
    }`}
  >
    <input
      type="checkbox"
      checked={checked}
      onChange={onToggle}
      className="sr-only"
    />
    <span
      aria-hidden="true"
      className={`mt-0.5 w-4 h-4 rounded-sm flex items-center justify-center shrink-0 border transition-colors ${
        checked
          ? 'bg-[#0C4A5E] dark:bg-[#38BDF8] border-[#0C4A5E] dark:border-[#38BDF8] text-white dark:text-[#081217]'
          : 'border-slate-400 dark:border-slate-600 bg-transparent'
      }`}
    >
      {checked && <Check className="w-3 h-3 stroke-[3]" />}
    </span>
    <span className="flex-1 leading-snug">{label}</span>
    <span className="font-mono tabular-nums text-[11px] font-bold text-[#0C4A5E] dark:text-[#38BDF8] shrink-0">
      +{weight}%
    </span>
  </label>
);

interface AtlasPhotoHeroProps {
  imageUrl: string;
  imageCaption: string;
  kicker: string;
  title: string;
  subtitle?: string;
  symbol?: string;
  accentColor?: string;
  onExpand: () => void;
}

export const AtlasSpecimenHero: React.FC<AtlasPhotoHeroProps> = ({
  imageUrl,
  imageCaption,
  kicker,
  title,
  subtitle,
  symbol,
  accentColor,
  onExpand,
}) => (
  <div className="rounded-lg overflow-hidden border border-slate-300/80 dark:border-[#1E3440] bg-white dark:bg-[#0F1E26]">
    <button
      type="button"
      onClick={onExpand}
      className="group relative block w-full aspect-[4/3] overflow-hidden bg-slate-900 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0284C7]"
    >
      <img
        src={imageUrl}
        alt={imageCaption}
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/25 to-slate-950/25" />

      <span className="absolute top-2.5 right-2.5 px-2 py-1 rounded-md bg-black/60 backdrop-blur-xs text-white text-[10px] font-semibold flex items-center gap-1">
        <Expand className="w-3 h-3" aria-hidden="true" />
        Perbesar
      </span>

      <div className="absolute bottom-3 inset-x-3 space-y-1">
        <div className="flex items-center gap-2">
          {symbol && (
            <span
              className="px-2 py-0.5 rounded-sm font-mono font-extrabold text-sm text-white border border-white/25"
              style={{ backgroundColor: accentColor || '#0C4A5E' }}
            >
              {symbol}
            </span>
          )}
          <p className="text-[11px] font-medium text-sky-200">{kicker}</p>
        </div>
        <h2 className="text-lg sm:text-xl font-extrabold text-white leading-tight text-balance">
          {title}
        </h2>
        {subtitle && (
          <p className="text-xs italic text-slate-200/90">{subtitle}</p>
        )}
      </div>
    </button>
    <p className="px-3 py-2 text-[11px] text-slate-600 dark:text-[#8CB0C2] border-t border-slate-200 dark:border-[#1E3440] leading-snug">
      {imageCaption}
    </p>
  </div>
);

interface AtlasAiBoxProps {
  aiLoading: boolean;
  aiPreviewUrl: string | null;
  aiError: string | null;
  aiResult: {
    suspectedCategory: string;
    targetId: string;
    suspectedName: string;
    confidenceLabel: string;
    visualObservations: string[];
    immediateFieldSteps: string[];
  } | null;
  onUpload: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onClear: () => void;
  onJumpToTarget?: (targetId: string) => void;
  canJump: boolean;
}

export const AtlasAiScreeningCard: React.FC<AtlasAiBoxProps> = ({
  aiLoading,
  aiPreviewUrl,
  aiError,
  aiResult,
  onUpload,
  onClear,
  onJumpToTarget,
  canJump,
}) => (
  <div className="rounded-lg border border-slate-300/80 dark:border-[#1E3440] bg-white dark:bg-[#0F1E26] p-3.5 space-y-2.5">
    <div className="flex items-start justify-between gap-2">
      <div>
        <h3 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
          <Camera className="w-3.5 h-3.5 text-[#0C4A5E] dark:text-[#38BDF8]" aria-hidden="true" />
          Skrining Cepat Foto Lapangan
        </h3>
        <p className="text-[11px] text-slate-500 dark:text-[#8CB0C2] mt-0.5">
          Unggah foto daun atau buah untuk cek dugaan awal sebelum sensus.
        </p>
      </div>
    </div>

    <label
      aria-disabled={aiLoading}
      className={`min-h-[40px] w-full px-3 py-2 rounded-md border border-dashed border-[#0C4A5E]/50 dark:border-[#38BDF8]/50 flex items-center justify-center gap-2 text-xs font-semibold transition-colors ${
        aiLoading
          ? 'opacity-70 cursor-wait bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
          : 'hover:bg-sky-50 dark:hover:bg-sky-950/30 cursor-pointer text-[#0C4A5E] dark:text-[#7DD3FC]'
      }`}
    >
      {aiLoading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <Camera className="w-3.5 h-3.5" aria-hidden="true" />
      )}
      <span>
        {aiLoading
          ? 'Menganalisis foto...'
          : aiPreviewUrl
            ? 'Ganti Foto Gejala'
            : 'Pilih / Ambil Foto Gejala'}
      </span>
      <input
        type="file"
        accept="image/*"
        disabled={aiLoading}
        onChange={onUpload}
        className="sr-only"
      />
    </label>

    {aiPreviewUrl && (
      <div className="flex items-center gap-2.5 p-2 rounded-md bg-slate-50 dark:bg-[#0B161D] border border-slate-200 dark:border-[#1E3440]">
        <img
          src={aiPreviewUrl}
          alt="Pratinjau foto gejala"
          className="w-12 h-12 rounded-sm object-cover shrink-0 border border-slate-200 dark:border-slate-700"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-100">
            {aiLoading ? 'Memeriksa gejala...' : 'Foto siap diperiksa'}
          </p>
          <button
            type="button"
            disabled={aiLoading}
            onClick={onClear}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 disabled:opacity-50"
          >
            <X className="w-3 h-3" aria-hidden="true" />
            Hapus
          </button>
        </div>
      </div>
    )}

    {aiError && (
      <div
        role="alert"
        className="p-2.5 rounded-md bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-800 dark:text-amber-200 flex items-start gap-1.5"
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{aiError}</span>
      </div>
    )}

    {aiResult && (
      <div className="p-2.5 rounded-md bg-sky-50/70 dark:bg-sky-950/30 border border-sky-200 dark:border-sky-900 text-[11px] space-y-1.5">
        <p className="font-bold text-slate-900 dark:text-white">
          Dugaan Awal: {aiResult.suspectedName} · {aiResult.confidenceLabel}
        </p>
        {aiResult.visualObservations.length > 0 && (
          <ul className="list-disc pl-4 space-y-0.5 text-slate-700 dark:text-slate-300">
            {aiResult.visualObservations.map((v, i) => (
              <li key={`${i}-${v}`}>{v}</li>
            ))}
          </ul>
        )}
        {canJump && onJumpToTarget && (
          <button
            type="button"
            onClick={() => onJumpToTarget(aiResult.targetId)}
            className="font-bold text-[#0C4A5E] dark:text-[#38BDF8] underline"
          >
            Buka Kartu {aiResult.suspectedName}
          </button>
        )}
      </div>
    )}
  </div>
);
