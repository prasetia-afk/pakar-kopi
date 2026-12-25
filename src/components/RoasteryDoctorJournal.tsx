import React, { useEffect, useRef } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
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

const ROMAN = ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii'] as const;

export function toRomanIndex(idx: number): string {
  return ROMAN[idx] || String(idx + 1);
}

const riskCopy = (level: CoffeeOptItem['severityPotential']) => {
  if (level === 'Tinggi') return 'Risiko tinggi';
  if (level === 'Sedang') return 'Risiko sedang';
  return 'Risiko rendah';
};

/* ============================================================================
 * 1. HAMA / OPT — Interactive Vinyl-Crate Expandable Poster Spines
 *    Desktop: 1 wide full-bleed poster + N narrow vertical clickable spines
 *    Mobile: Horizontal snap-scroll lookbook + numbered quick-jump rail
 * ========================================================================== */

interface RoasteryOptSpineStageProps {
  opts: CoffeeOptItem[];
  activeOpt: CoffeeOptItem;
  optFilter: 'all' | 'hama' | 'penyakit';
  onFilterChange: (f: 'all' | 'hama' | 'penyakit') => void;
  onSelectOpt: (id: string) => void;
  onExpandActive: () => void;
}

export const RoasteryOptSpineStage: React.FC<RoasteryOptSpineStageProps> = ({
  opts,
  activeOpt,
  optFilter,
  onFilterChange,
  onSelectOpt,
  onExpandActive,
}) => {
  const mobileRailRef = useRef<HTMLDivElement | null>(null);
  const mobileCardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  useEffect(() => {
    const syncScroll = (instant = false) => {
      const rail = mobileRailRef.current;
      const card = mobileCardRefs.current[activeOpt.id];
      if (!rail || !card || rail.offsetParent === null) return;
      const targetLeft = card.offsetLeft - (rail.clientWidth - card.clientWidth) / 2;
      rail.scrollTo({ left: Math.max(0, targetLeft), behavior: instant ? 'auto' : 'smooth' });
    };
    syncScroll(false);
    const mq = window.matchMedia('(max-width: 1023px)');
    const onMq = () => syncScroll(true);
    mq.addEventListener('change', onMq);
    return () => mq.removeEventListener('change', onMq);
  }, [activeOpt.id]);

  const activeIdx = Math.max(
    0,
    opts.findIndex((o) => o.id === activeOpt.id)
  );

  const goPrev = () => {
    if (opts.length === 0) return;
    const prevIdx = (activeIdx - 1 + opts.length) % opts.length;
    onSelectOpt(opts[prevIdx].id);
  };

  const goNext = () => {
    if (opts.length === 0) return;
    const nextIdx = (activeIdx + 1) % opts.length;
    onSelectOpt(opts[nextIdx].id);
  };

  return (
    <section
      aria-label="Arsip foto hama dan penyakit kopi gaya punggung majalah"
      className="space-y-3"
    >
      {/* Editorial Header Strip — unboxed, single-line controls */}
      <div className="flex flex-wrap items-end justify-between gap-3 pb-2.5 border-b border-[#D8C9B5] dark:border-[#3A2B22]">
        <div className="min-w-0">
          <p className="text-[11px] italic font-display text-[#8B5A3C] dark:text-[#D49A6A]">
            Rak Arsip OPT · Geser atau pilih punggung katalog
          </p>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#241812] dark:text-[#F5ECE2] leading-tight">
            {opts.length} Pelat Spesimen Lapangan
          </h2>
        </div>

        <div className="flex items-center gap-4">
          <div
            role="group"
            aria-label="Filter kategori OPT"
            className="inline-flex items-center gap-1"
          >
            {(['all', 'hama', 'penyakit'] as const).map((f) => {
              const active = optFilter === f;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => onFilterChange(f)}
                  className={`px-2.5 py-1.5 text-[11px] font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-[#5C2D16] dark:border-[#E0A16A] text-[#5C2D16] dark:text-[#E8B685]'
                      : 'border-transparent text-[#7B6251] dark:text-[#B8A393] hover:text-[#241812] dark:hover:text-[#F5ECE2]'
                  }`}
                >
                  {f === 'all' ? 'Semua' : f === 'hama' ? 'Hama' : 'Penyakit'}
                </button>
              );
            })}
          </div>

          <div className="hidden sm:inline-flex items-center gap-1.5 shrink-0">
            <span className="font-mono tabular-nums text-[11px] text-[#7B6251] dark:text-[#B8A393] pr-1">
              {String(activeIdx + 1).padStart(2, '0')} / {String(opts.length).padStart(2, '0')}
            </span>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Spesimen sebelumnya"
              className="w-8 h-8 rounded-full border border-[#D3C3AE] dark:border-[#49382E] bg-[#FFFDF8] dark:bg-[#1E1612] text-[#241812] dark:text-[#F5ECE2] flex items-center justify-center hover:border-[#5C2D16] dark:hover:border-[#E0A16A] transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Spesimen berikutnya"
              className="w-8 h-8 rounded-full border border-[#D3C3AE] dark:border-[#49382E] bg-[#FFFDF8] dark:bg-[#1E1612] text-[#241812] dark:text-[#F5ECE2] flex items-center justify-center hover:border-[#5C2D16] dark:hover:border-[#E0A16A] transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* DESKTOP: Interactive Expandable Accordion Spines */}
      <div className="hidden lg:flex items-stretch gap-2 h-[350px] w-full">
        {opts.map((opt, idx) => {
          const isActive = opt.id === activeOpt.id;
          const plateNo = String(idx + 1).padStart(2, '0');

          if (isActive) {
            return (
              <div
                key={opt.id}
                className="relative flex-1 min-w-0 overflow-hidden rounded-lg bg-[#1A110C] shadow-[0_14px_34px_-14px_rgba(36,24,18,0.45)] transition-all duration-300"
              >
                <img
                  src={opt.imageUrl}
                  alt={opt.name}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                {/* Editorial bottom-left scrim for >= 4.5:1 text contrast */}
                <div className="absolute inset-0 bg-gradient-to-t from-[#140D09]/92 via-[#140D09]/40 to-[#140D09]/15" />

                <div className="absolute top-4 left-4 right-4 flex items-center justify-between gap-3">
                  <span className="font-mono tabular-nums text-[11px] font-bold tracking-wider text-[#F5ECE2]/95">
                    No. {plateNo} · {opt.category === 'hama' ? 'Hama' : 'Penyakit'} · {opt.zoneLabel}
                  </span>
                  <button
                    type="button"
                    onClick={onExpandActive}
                    className="px-3 py-1.5 rounded-sm bg-[#140D09]/70 backdrop-blur-[2px] border border-[#F5ECE2]/25 text-[#F5ECE2] text-[11px] font-semibold inline-flex items-center gap-1.5 hover:bg-[#140D09]/90 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                  >
                    <Expand className="w-3.5 h-3.5" aria-hidden="true" />
                    Perbesar Foto
                  </button>
                </div>

                <div className="absolute bottom-5 left-5 right-5 max-w-2xl space-y-1.5">
                  <p className="text-xs italic font-display text-[#E8B685]">
                    {opt.latinName} · {riskCopy(opt.severityPotential)}
                  </p>
                  <h3 className="font-display text-2xl xl:text-3xl font-bold text-[#FFFDF8] leading-tight text-balance">
                    {opt.name}
                  </h3>
                  <p className="text-xs sm:text-[13px] text-[#EDE3D5] leading-relaxed line-clamp-2 max-w-xl">
                    {opt.summary}
                  </p>
                </div>
              </div>
            );
          }

          return (
            <button
              key={opt.id}
              type="button"
              onClick={() => onSelectOpt(opt.id)}
              aria-pressed={false}
              aria-label={`Buka spesimen ${opt.name}`}
              className="group relative w-[64px] xl:w-[76px] shrink-0 overflow-hidden rounded-lg bg-[#241812] text-left cursor-pointer transition-all duration-300 hover:w-[92px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A0522D] dark:focus-visible:ring-[#E0A16A]"
            >
              <img
                src={opt.imageUrl}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover opacity-55 sepia-[0.35] transition-all duration-300 group-hover:opacity-80 group-hover:sepia-0 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-b from-[#140D09]/70 via-[#1C120D]/60 to-[#140D09]/88" />

              <span className="absolute top-3.5 inset-x-0 text-center font-mono tabular-nums text-[11px] font-bold text-[#E8B685]">
                {plateNo}
              </span>

              <div className="absolute inset-x-0 top-12 bottom-5 flex items-end justify-center overflow-hidden px-1">
                <span className="font-display text-xs xl:text-[13px] font-semibold text-[#F5ECE2] tracking-wide [writing-mode:vertical-rl] rotate-180 line-clamp-1 max-h-full truncate">
                  {opt.name}
                </span>
              </div>
            </button>
          );
        })}
      </div>

      {/* MOBILE & TABLET: Snap-Scroll Lookbook + Quick Number Index */}
      <div className="lg:hidden space-y-2.5">
        <div
          ref={mobileRailRef}
          className="relative flex overflow-x-auto snap-x snap-mandatory gap-3 pb-1 -mx-1 px-1"
        >
          {opts.map((opt, idx) => {
            const isActive = opt.id === activeOpt.id;
            const plateNo = String(idx + 1).padStart(2, '0');
            return (
              <div
                key={opt.id}
                ref={(node) => {
                  mobileCardRefs.current[opt.id] = node;
                }}
                onClick={() => onSelectOpt(opt.id)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectOpt(opt.id);
                  }
                }}
                aria-pressed={isActive}
                className={`relative w-[84vw] max-w-[330px] shrink-0 snap-center aspect-[4/3] overflow-hidden rounded-lg bg-[#1A110C] cursor-pointer transition-all ${
                  isActive
                    ? 'ring-2 ring-[#5C2D16] dark:ring-[#E0A16A] shadow-lg'
                    : 'opacity-85 border border-[#DED2C0] dark:border-[#342720]'
                }`}
              >
                <img
                  src={opt.imageUrl}
                  alt={opt.name}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#140D09]/92 via-[#140D09]/35 to-transparent" />
                <div className="absolute top-2.5 left-3 right-3 flex items-center justify-between gap-2">
                  <span className="font-mono tabular-nums text-[10px] font-bold text-[#F5ECE2]">
                    No. {plateNo} · {opt.category === 'hama' ? 'Hama' : 'Penyakit'}
                  </span>
                  {isActive && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onExpandActive();
                      }}
                      className="px-2 py-1 rounded-sm bg-[#140D09]/75 text-[#F5ECE2] text-[10px] font-semibold inline-flex items-center gap-1"
                    >
                      <Expand className="w-3 h-3" aria-hidden="true" />
                      Perbesar
                    </button>
                  )}
                </div>
                <div className="absolute bottom-3 left-3 right-3 space-y-0.5">
                  <p className="text-[11px] italic font-display text-[#E8B685]">
                    {opt.latinName} · {riskCopy(opt.severityPotential)}
                  </p>
                  <p className="font-display text-base font-bold text-[#FFFDF8] leading-snug">
                    {opt.name}
                  </p>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1 overflow-x-auto">
            {opts.map((opt, idx) => {
              const isActive = opt.id === activeOpt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onSelectOpt(opt.id)}
                  className={`min-w-[34px] h-8 px-2 rounded-sm font-mono tabular-nums text-[11px] font-bold transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#5C2D16] dark:bg-[#E0A16A] text-[#FFFDF8] dark:text-[#1A110C]'
                      : 'border border-[#D3C3AE] dark:border-[#3E2F26] bg-[#FFFDF8] dark:bg-[#1E1612] text-[#6E5646] dark:text-[#C5AE9B]'
                  }`}
                >
                  {String(idx + 1).padStart(2, '0')}
                </button>
              );
            })}
          </div>
          <span className="text-[11px] italic text-[#7B6251] dark:text-[#B8A393] shrink-0">
            Geser →
          </span>
        </div>
      </div>
    </section>
  );
};

/* ============================================================================
 * 2. DEFISIENSI HARA — Pantone-Inspired Botanical Nutrient Swatch Bar
 *    6 tall color-blocked cards across desktop, snap-scroll on mobile
 * ========================================================================== */

interface RoasteryHaraSwatchStripProps {
  defs: CoffeeDeficiencyItem[];
  activeDef: CoffeeDeficiencyItem;
  zoneFilterDef: 'all' | 'daun_tua' | 'daun_muda' | 'pucuk_ranting';
  onZoneChange: (z: 'all' | 'daun_tua' | 'daun_muda' | 'pucuk_ranting') => void;
  onSelectDef: (id: string) => void;
}

const ZONE_TABS: Array<{ id: 'all' | 'daun_tua' | 'daun_muda' | 'pucuk_ranting'; label: string }> = [
  { id: 'all', label: 'Semua' },
  { id: 'daun_tua', label: 'Daun Tua' },
  { id: 'daun_muda', label: 'Daun Muda' },
  { id: 'pucuk_ranting', label: 'Pucuk' },
];

export const RoasteryHaraSwatchStrip: React.FC<RoasteryHaraSwatchStripProps> = ({
  defs,
  activeDef,
  zoneFilterDef,
  onZoneChange,
  onSelectDef,
}) => {
  const swatchRailRef = useRef<HTMLDivElement | null>(null);
  const swatchRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    const syncScroll = (instant = false) => {
      const rail = swatchRailRef.current;
      const card = swatchRefs.current[activeDef.id];
      if (!rail || !card || window.innerWidth >= 1024) return;
      const targetLeft = card.offsetLeft - (rail.clientWidth - card.clientWidth) / 2;
      rail.scrollTo({ left: Math.max(0, targetLeft), behavior: instant ? 'auto' : 'smooth' });
    };
    syncScroll(false);
    const mq = window.matchMedia('(max-width: 1023px)');
    const onMq = () => syncScroll(true);
    mq.addEventListener('change', onMq);
    return () => mq.removeEventListener('change', onMq);
  }, [activeDef.id]);

  return (
    <section
      aria-label="Pita kartu swatch unsur hara kopi"
      className="space-y-3"
    >
      <div className="flex flex-wrap items-end justify-between gap-3 pb-2.5 border-b border-[#D8C9B5] dark:border-[#3A2B22]">
        <div className="min-w-0">
          <p className="text-[11px] italic font-display text-[#8B5A3C] dark:text-[#D49A6A]">
            Palet Botani Kopi · {defs.length} Kartu Unsur
          </p>
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#241812] dark:text-[#F5ECE2] leading-tight">
            Pita Spektrum Defisiensi Hara
          </h2>
        </div>

        <div
          role="group"
          aria-label="Filter zona daun kopi"
          className="inline-flex flex-wrap items-center gap-1"
        >
          {ZONE_TABS.map((z) => {
            const active = zoneFilterDef === z.id;
            return (
              <button
                key={z.id}
                type="button"
                onClick={() => onZoneChange(z.id)}
                className={`px-2.5 py-1.5 text-[11px] font-semibold border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'border-[#5C2D16] dark:border-[#E0A16A] text-[#5C2D16] dark:text-[#E8B685]'
                    : 'border-transparent text-[#7B6251] dark:text-[#B8A393] hover:text-[#241812] dark:hover:text-[#F5ECE2]'
                }`}
              >
                {z.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Horizontal Swatch Deck: flex snap on mobile, crisp 6-up grid on desktop */}
      <div
        ref={swatchRailRef}
        className="relative flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-2 pt-1.5 -mx-1 px-1 lg:mx-0 lg:px-0 lg:grid lg:grid-cols-6 lg:overflow-visible"
      >
        {defs.map((def, idx) => {
          const isActive = def.id === activeDef.id;
          return (
            <button
              key={def.id}
              ref={(node) => {
                swatchRefs.current[def.id] = node;
              }}
              type="button"
              onClick={() => onSelectDef(def.id)}
              aria-pressed={isActive}
              className={`group w-[148px] sm:w-[162px] lg:w-auto shrink-0 snap-start overflow-hidden rounded-md text-left flex flex-col transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A0522D] dark:focus-visible:ring-[#E0A16A] border ${
                isActive
                  ? '-translate-y-1.5 bg-[#FFFDF8] dark:bg-[#261B15] border-[#241812] dark:border-[#F5ECE2] shadow-[0_12px_26px_-10px_rgba(36,24,18,0.42)] dark:shadow-[0_12px_28px_-10px_rgba(0,0,0,0.75)]'
                  : 'bg-[#FFFDF8] dark:bg-[#1E1612] border-[#DED2C0] dark:border-[#342720] hover:-translate-y-0.5 hover:border-[#8B5A3C] dark:hover:border-[#E0A16A]/70'
              }`}
            >
              {/* Photo top band */}
              <div className="relative h-[88px] lg:h-[96px] w-full overflow-hidden bg-[#241812]">
                <img
                  src={def.imageUrl}
                  alt={def.title}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className={`w-full h-full object-cover transition-all duration-300 group-hover:scale-105 ${
                    isActive
                      ? 'saturate-110'
                      : 'sepia-[0.18] saturate-[0.85] group-hover:sepia-0 group-hover:saturate-100'
                  }`}
                />
                <span className="absolute top-1.5 left-1.5 font-mono tabular-nums text-[9px] font-bold text-[#F5ECE2] bg-[#140D09]/70 px-1.5 py-0.5 rounded-[2px]">
                  0{idx + 1}
                </span>
              </div>

              {/* Signature Pantone-like Element Swatch Band */}
              <div
                className="relative px-3 py-2.5 text-white flex items-baseline justify-between gap-2"
                style={{ backgroundColor: def.accentColor }}
              >
                <div className="absolute inset-0 bg-gradient-to-br from-black/5 to-black/22 pointer-events-none" />
                <span className="relative font-display text-2xl font-bold leading-none tracking-tight">
                  {def.symbol}
                </span>
                <span className="relative text-[10px] font-mono tabular-nums opacity-95 uppercase tracking-wider">
                  {isActive ? 'Aktif' : 'Pilih'}
                </span>
              </div>

              {/* Clean warm paper caption strip */}
              <div className="px-3 py-2.5 flex-1 flex flex-col justify-between gap-0.5">
                <p className="font-display font-bold text-xs text-[#241812] dark:text-[#F5ECE2] leading-snug">
                  {def.nutrient}
                </p>
                <p className="text-[11px] italic text-[#7B6251] dark:text-[#B8A393] leading-tight">
                  {def.zoneLabel}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
};

/* ============================================================================
 * 3. ROAST CURVE TICK RULER — Unique Horizontal Validation Scale for Hara
 * ========================================================================== */

interface RoasteryRoastCurveRulerProps {
  score: number;
  heading: string;
  caption: string;
}

export const RoasteryRoastCurveRuler: React.FC<RoasteryRoastCurveRulerProps> = ({
  score,
  heading,
  caption,
}) => {
  const clamped = Math.max(0, Math.min(100, score));
  const ticks = [0, 25, 50, 75, 100];

  return (
    <div className="space-y-3 pb-3 border-b border-dashed border-[#D3C3AE] dark:border-[#3E2F26]">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-display font-bold text-sm text-[#241812] dark:text-[#F5ECE2]">
            {heading}
          </h3>
          <p className="text-[11px] text-[#6E5646] dark:text-[#B8A393] leading-snug">
            {caption}
          </p>
        </div>
        <span className="font-display text-3xl font-bold tabular-nums text-[#5C2D16] dark:text-[#E8B685] leading-none">
          {clamped}%
        </span>
      </div>

      {/* Horizontal ruler */}
      <div className="space-y-1.5">
        <div className="relative h-2.5 w-full rounded-full bg-[#EAE0D1] dark:bg-[#2F231C] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-[#8B5A3C] to-[#5C2D16] dark:from-[#C78550] dark:to-[#E8B685] transition-all duration-300"
            style={{ width: `${clamped}%` }}
          />
        </div>
        <div className="flex items-center justify-between text-[10px] font-mono tabular-nums text-[#7B6251] dark:text-[#B8A393]">
          {ticks.map((t) => (
            <span
              key={t}
              className={clamped >= t && t > 0 ? 'font-bold text-[#5C2D16] dark:text-[#E8B685]' : ''}
            >
              {t}%
            </span>
          ))}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * 4. CIRCULAR DIAL & CUPPING CHECKLIST ROW — Shared Editorial Primitives
 * ========================================================================== */

interface RoasteryDialProps {
  score: number;
  threshold?: number;
  unlocked?: boolean;
  heading: string;
  caption: string;
}

export const RoasteryEvidenceDial: React.FC<RoasteryDialProps> = ({
  score,
  threshold,
  unlocked = false,
  heading,
  caption,
}) => {
  const clamped = Math.max(0, Math.min(100, score));
  const size = 66;
  const stroke = 5.5;
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const dashOffset = c * (1 - clamped / 100);
  const strokeColor =
    threshold !== undefined ? (unlocked ? '#2D6A4F' : '#A0522D') : '#8B4513';
  const darkStrokeColor =
    threshold !== undefined ? (unlocked ? '#6EE7B7' : '#E0A16A') : '#E0A16A';

  return (
    <div className="flex items-center gap-3.5 pb-3 border-b border-dashed border-[#D3C3AE] dark:border-[#3E2F26]">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            className="stroke-[#EAE0D1] dark:stroke-[#342720]"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={dashOffset}
            className="transition-all duration-300 dark:hidden"
            style={{ stroke: strokeColor }}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            strokeWidth={stroke}
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={dashOffset}
            className="transition-all duration-300 hidden dark:block"
            style={{ stroke: darkStrokeColor }}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="font-mono tabular-nums text-sm font-extrabold text-[#241812] dark:text-[#F5ECE2] leading-none">
            {clamped}%
          </span>
        </div>
      </div>

      <div className="min-w-0 flex-1 space-y-0.5">
        <h3 className="font-display font-bold text-sm text-[#241812] dark:text-[#F5ECE2] flex items-center gap-1.5">
          {threshold !== undefined &&
            (unlocked ? (
              <Unlock className="w-3.5 h-3.5 text-[#2D6A4F] dark:text-[#6EE7B7] shrink-0" aria-hidden="true" />
            ) : (
              <Lock className="w-3.5 h-3.5 text-[#A0522D] dark:text-[#E0A16A] shrink-0" aria-hidden="true" />
            ))}
          <span className="leading-snug">{heading}</span>
        </h3>
        <p className="text-[11px] text-[#6E5646] dark:text-[#B8A393] leading-snug">
          {caption}
        </p>
      </div>
    </div>
  );
};

interface RoasteryCheckRowProps {
  label: string;
  weight: number;
  checked: boolean;
  onToggle: () => void;
}

export const RoasteryChecklistRow: React.FC<RoasteryCheckRowProps> = ({
  label,
  weight,
  checked,
  onToggle,
}) => (
  <label
    className={`flex items-start gap-2.5 py-2.5 px-2 rounded-sm cursor-pointer transition-colors text-xs ${
      checked
        ? 'bg-[#F6E7D8]/75 dark:bg-[#3A2418]/75 text-[#241812] dark:text-[#F5ECE2]'
        : 'hover:bg-[#F5EFE6] dark:hover:bg-[#261B15]/70 text-[#3F2E23] dark:text-[#E5D7C8]'
    }`}
  >
    <input type="checkbox" checked={checked} onChange={onToggle} className="sr-only" />
    <span
      aria-hidden="true"
      className={`mt-0.5 w-4 h-4 rounded-sm flex items-center justify-center shrink-0 border transition-colors ${
        checked
          ? 'bg-[#5C2D16] dark:bg-[#E0A16A] border-[#5C2D16] dark:border-[#E0A16A] text-[#FFFDF8] dark:text-[#1A110C]'
          : 'border-[#BFA992] dark:border-[#634D3E]'
      }`}
    >
      {checked && <Check className="w-2.5 h-2.5 stroke-[3]" />}
    </span>
    <span className="flex-1 leading-snug">{label}</span>
    <span className="font-mono tabular-nums text-[11px] font-semibold text-[#8B5A3C] dark:text-[#E0A16A] shrink-0">
      +{weight}%
    </span>
  </label>
);

/* ============================================================================
 * 5. PHOTO NOTE CARD — Open Minimalist Dashed Upload Strip
 * ========================================================================== */

interface RoasteryAiBoxProps {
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

export const RoasteryPhotoNoteCard: React.FC<RoasteryAiBoxProps> = ({
  aiLoading,
  aiPreviewUrl,
  aiError,
  aiResult,
  onUpload,
  onClear,
  onJumpToTarget,
  canJump,
}) => (
  <div className="pt-4 border-t border-dashed border-[#D3C3AE] dark:border-[#3E2F26] space-y-2.5">
    <div className="space-y-0.5">
      <h3 className="font-display font-bold text-xs text-[#241812] dark:text-[#F5ECE2] flex items-center gap-1.5">
        <Camera className="w-3.5 h-3.5 text-[#5C2D16] dark:text-[#E0A16A]" aria-hidden="true" />
        Catatan Foto &amp; Skrining Awal
      </h3>
      <p className="text-[11px] text-[#6E5646] dark:text-[#B8A393]">
        Tempel foto daun atau cherry kopi untuk pemeriksaan awal sebelum sensus.
      </p>
    </div>

    <label
      aria-disabled={aiLoading}
      className={`min-h-[40px] w-full px-3 py-2 rounded-sm border border-dashed border-[#BFA992] dark:border-[#534033] bg-[#FFFDF8]/70 dark:bg-[#1E1612]/80 flex items-center justify-center gap-2 text-xs font-semibold transition-colors ${
        aiLoading
          ? 'opacity-70 cursor-wait text-[#6E5646]'
          : 'cursor-pointer text-[#5C2D16] dark:text-[#E8B685] hover:bg-[#F6E7D8] dark:hover:bg-[#322219]'
      }`}
    >
      {aiLoading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
      ) : (
        <Camera className="w-3.5 h-3.5" aria-hidden="true" />
      )}
      <span>
        {aiLoading
          ? 'Memeriksa foto...'
          : aiPreviewUrl
            ? 'Ganti Foto Sampel'
            : 'Unggah Foto Sampel'}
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
      <div className="flex items-center gap-2.5 p-2 rounded-sm bg-[#FFFDF8] dark:bg-[#241A15] border border-[#DED2C0] dark:border-[#342720]">
        <img
          src={aiPreviewUrl}
          alt="Pratinjau foto gejala"
          className="w-12 h-12 rounded-[2px] object-cover shrink-0 border border-[#DED2C0] dark:border-[#3E2F26]"
        />
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold text-[#241812] dark:text-[#F5ECE2]">
            {aiLoading ? 'Sedang menganalisis...' : 'Foto sampel terpasang'}
          </p>
          <button
            type="button"
            disabled={aiLoading}
            onClick={onClear}
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#7B6251] hover:text-rose-700 dark:text-[#B8A393] dark:hover:text-rose-400 disabled:opacity-50"
          >
            <X className="w-3 h-3" aria-hidden="true" />
            Lepas Foto
          </button>
        </div>
      </div>
    )}

    {aiError && (
      <div
        role="alert"
        className="p-2.5 rounded-sm bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-[11px] text-amber-900 dark:text-amber-200 flex items-start gap-1.5"
      >
        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
        <span>{aiError}</span>
      </div>
    )}

    {aiResult && (
      <div className="p-2.5 rounded-sm bg-[#F6E7D8]/70 dark:bg-[#2F2018] border border-[#DFBFA1] dark:border-[#7C3A1B] text-[11px] space-y-1">
        <p className="font-display font-bold text-[#241812] dark:text-[#F5ECE2]">
          Dugaan: {aiResult.suspectedName} · {aiResult.confidenceLabel}
        </p>
        {aiResult.visualObservations.length > 0 && (
          <ul className="list-disc pl-4 space-y-0.5 text-[#4A382B] dark:text-[#E5D7C8]">
            {aiResult.visualObservations.map((v, i) => (
              <li key={`${i}-${v}`}>{v}</li>
            ))}
          </ul>
        )}
        {canJump && onJumpToTarget && (
          <button
            type="button"
            onClick={() => onJumpToTarget(aiResult.targetId)}
            className="font-bold text-[#5C2D16] dark:text-[#E8B685] underline"
          >
            Buka Pelat {aiResult.suspectedName}
          </button>
        )}
      </div>
    )}
  </div>
);
