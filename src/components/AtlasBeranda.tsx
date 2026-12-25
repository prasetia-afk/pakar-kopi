import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Calendar,
  CloudRain,
  Coins,
  ExternalLink,
  FlaskConical,
  Layers,
  MapPin,
  Plus,
  RefreshCw,
  Stethoscope,
  Sun,
  ThermometerSun,
} from 'lucide-react';
import { SeasonCalendarCard } from './SeasonCalendarCard';
import { DualBarChart } from './SimpleCharts';
import { buildGoogleMapsExternalUrl } from '../domain/locationUtils';
import { formatIdr, formatNumber, formatShortDate } from '../utils/formatters';
import type { BerandaThemeSharedProps } from './RoasteryBeranda';

export const AtlasBeranda: React.FC<BerandaThemeSharedProps> = ({
  block,
  heroSrc,
  heroAlt,
  heroImgError,
  onHeroImgError,
  cultivarName,
  cultivarPotentialKgHa,
  coopSettings,
  detailMode,
  isMandorView,
  currentYear,
  currentMonth,
  availableYears,
  periodYear,
  onPeriodYearChange,
  periodLabel,
  financials,
  realizedChemKg,
  grandTotalChemKg,
  fertilizerProgressPct,
  activeFieldLogsCount,
  upcomingReminders,
  weather,
  weatherLoading,
  weatherError,
  weatherSyncedAt,
  weatherRegimeLabel,
  onRefreshWeather,
  onOpenLocation,
  fertilizations,
  fieldLogs,
  displayedAnnouncements,
  targetedAnnouncementsIds,
  unreadAnnCount,
  readSet,
  showAllAnn,
  onToggleShowAllAnn,
  showOtherGroupAnn,
  onToggleOtherGroupAnn,
  hiddenGroupAnnCount,
  memberGroupLabel,
  onMarkAnnRead,
  duesEval,
  showAllDuesMonths,
  onToggleAllDuesMonths,
  phenologyStages,
  activePhenologyStage,
  onSelectPhenology,
  showAllPhenology,
  onToggleShowAllPhenology,
  ageYears,
  ageClassLabel,
  onNavigateTab,
  onQuickHarvest,
  onEditBlock,
  onOpenPocketGuide,
}) => {
  const [chartTab, setChartTab] = useState<'tonase' | 'kas'>('tonase');
  const dueCells = showAllDuesMonths ? duesEval.cells : duesEval.cells.slice(-8);
  const yieldBenchmarkPct =
    cultivarPotentialKgHa > 0
      ? Math.min(100, Math.round((financials.yieldGreenBeanKgPerHa / cultivarPotentialKgHa) * 100))
      : 0;
  const rainMax = Math.max(
    1,
    ...(weather?.days.map((d) => d.precipitationMm) || [1])
  );

  return (
    <div className="space-y-3.5">
      {/* 1. NEO-SWISS BENTO COMMAND DECK — 3 Asymmetric Focal Tiles */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-3 items-stretch">
        {/* Tile A: Satellite Field Frame (5 cols) */}
        <div className="lg:col-span-5 relative overflow-hidden rounded-lg border border-slate-900/15 dark:border-[#1E3A4A] bg-[#081A24] min-h-[220px] shadow-[3px_3px_0_rgba(12,74,94,0.18)] dark:shadow-[3px_3px_0_rgba(56,189,248,0.18)]">
          {!heroImgError && (
            <img
              src={heroSrc}
              alt={heroAlt}
              referrerPolicy="no-referrer"
              onError={onHeroImgError}
              className="absolute inset-0 w-full h-full object-cover"
            />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#05121A]/94 via-[#082230]/55 to-[#05121A]/40" />

          <div className="relative z-10 h-full p-4 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between gap-2 text-[10px] font-mono tabular-nums text-sky-200">
              <span>
                {Number(block.latitude || 0).toFixed(4)}, {Number(block.longitude || 0).toFixed(4)}
              </span>
              <span>{block.elevationMdpl} mdpl</span>
            </div>

            <div className="space-y-2">
              <div className="space-y-0.5">
                <p className="text-[11px] font-mono text-sky-300">
                  {cultivarName} · {formatNumber(block.areaHa, 2)} ha · {formatNumber(block.treeCount, 0)} pokok
                </p>
                <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white leading-tight text-balance">
                  {block.blockName}
                </h1>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                {!isMandorView && (
                  <button
                    type="button"
                    onClick={onEditBlock}
                    className="min-h-[32px] px-2.5 py-1 rounded-sm bg-white/15 border border-white/25 text-white text-[11px] font-semibold hover:bg-white/25 transition-colors cursor-pointer"
                  >
                    Profil Blok
                  </button>
                )}
                {onOpenPocketGuide && (
                  <button
                    type="button"
                    onClick={onOpenPocketGuide}
                    className="min-h-[32px] px-2.5 py-1 rounded-sm bg-white/15 border border-white/25 text-white text-[11px] font-semibold hover:bg-white/25 transition-colors inline-flex items-center gap-1 cursor-pointer"
                  >
                    <BookOpen className="w-3 h-3" aria-hidden="true" />
                    Panduan Saku
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onOpenLocation('map', 'google_sat')}
                  className="min-h-[32px] px-2.5 py-1 rounded-sm bg-white/15 border border-white/25 text-sky-100 text-[11px] font-semibold hover:bg-white/25 transition-colors inline-flex items-center gap-1 cursor-pointer"
                >
                  <Layers className="w-3 h-3" aria-hidden="true" />
                  Satelit
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Tile B: Solid-Accent Productivity Focal Block (4 cols) */}
        <div className="lg:col-span-4 rounded-lg border border-[#0C4A5E] dark:border-[#38BDF8]/40 bg-[#0C4A5E] dark:bg-[#0D2430] text-white p-4 flex flex-col justify-between gap-4 shadow-[3px_3px_0_rgba(12,74,94,0.22)] dark:shadow-[3px_3px_0_rgba(56,189,248,0.2)]">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-[10px] font-mono uppercase tracking-wider text-sky-200/90">
                Produktivitas · {periodLabel}
              </p>
              <p className="text-3xl sm:text-[2.25rem] font-extrabold font-mono tabular-nums leading-none mt-1.5">
                {formatNumber(financials.yieldGreenBeanKgPerHa, 0)}
                <span className="text-sm font-semibold text-sky-200 ml-1.5">kg/ha</span>
              </p>
            </div>
            <select
              aria-label="Pilih periode tahun kinerja blok"
              value={String(periodYear)}
              onChange={(e) => {
                const v = e.target.value;
                onPeriodYearChange(v === 'all' ? 'all' : Number(v));
              }}
              className="min-h-[30px] px-2 py-0.5 rounded-sm border border-white/25 bg-black/20 text-[11px] font-mono font-semibold text-white shrink-0"
            >
              {availableYears.length === 0 && (
                <option className="text-slate-900" value={String(currentYear)}>
                  {currentYear}
                </option>
              )}
              {availableYears.map((y) => (
                <option className="text-slate-900" key={y} value={String(y)}>
                  {y}
                </option>
              ))}
              <option className="text-slate-900" value="all">
                Semua
              </option>
            </select>
          </div>

          {/* Cultivar potential benchmark bar */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-sky-100/90">
              <span>Capai {yieldBenchmarkPct}% potensi kultivar</span>
              <span>{formatNumber(cultivarPotentialKgHa, 0)} kg/ha</span>
            </div>
            <div className="h-2 w-full bg-white/15 rounded-xs overflow-hidden">
              <div
                className="h-full bg-[#38BDF8] transition-all duration-300"
                style={{ width: `${yieldBenchmarkPct}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-end justify-between gap-3 pt-2 border-t border-white/15">
            <div>
              <p className="text-[10px] font-mono uppercase text-sky-200/80">Green Bean (12,5%)</p>
              <p className="text-base font-bold font-mono tabular-nums">
                {formatNumber(financials.totalGreenBeanKg, 1)} kg
                <span className="text-[11px] font-normal text-sky-200 ml-1.5">
                  · Merah {financials.avgRedCherryPercent}%
                </span>
              </p>
            </div>
            <button
              type="button"
              onClick={onQuickHarvest}
              className="min-h-[38px] px-3.5 py-1.5 rounded-sm bg-[#38BDF8] text-[#06131A] text-xs font-extrabold hover:bg-sky-300 transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Catat Panen
            </button>
          </div>
        </div>

        {/* Tile C: Live Weather Radar Spark-Bars (3 cols) */}
        <div className="lg:col-span-3 rounded-lg border border-slate-300 dark:border-[#1E3440] bg-white dark:bg-[#0D1A22] p-3.5 flex flex-col justify-between gap-3 shadow-[3px_3px_0_rgba(15,23,42,0.08)] dark:shadow-[3px_3px_0_rgba(56,189,248,0.12)]">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-mono uppercase tracking-wider text-[#0C4A5E] dark:text-[#38BDF8]">
                Radar Cuaca 5H (mm)
              </p>
              <h2 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5 truncate mt-0.5">
                {block.weatherRegime === 'hujan_lebat' ? (
                  <CloudRain className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                ) : block.weatherRegime === 'kemarau' ? (
                  <ThermometerSun className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
                ) : (
                  <Sun className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                )}
                <span className="truncate">{weatherRegimeLabel}</span>
              </h2>
            </div>
            <button
              type="button"
              onClick={onRefreshWeather}
              disabled={weatherLoading}
              aria-label="Segarkan prakiraan cuaca real-time"
              className="w-8 h-8 rounded-sm border border-slate-300 dark:border-[#244050] flex items-center justify-center text-[#0C4A5E] dark:text-[#38BDF8] hover:bg-slate-100 dark:hover:bg-[#132632] disabled:opacity-50 cursor-pointer shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {weather ? (
            <div className="grid grid-cols-5 gap-1.5 items-end pt-1">
              {weather.days.map((d) => {
                const hPct = Math.max(10, Math.round((d.precipitationMm / rainMax) * 100));
                return (
                  <div key={d.date} title={d.weatherDesc || undefined} className="text-center space-y-1">
                    <div className="h-14 w-full bg-slate-100 dark:bg-[#081217] rounded-xs flex items-end p-0.5">
                      <span
                        className={`w-full rounded-[1px] block ${
                          d.source === 'bmkg'
                            ? 'bg-[#0C4A5E] dark:bg-[#38BDF8]'
                            : 'bg-slate-400 dark:bg-slate-500'
                        }`}
                        style={{ height: `${hPct}%` }}
                      />
                    </div>
                    <p className="text-[10px] font-mono tabular-nums font-bold text-slate-800 dark:text-slate-100">
                      {d.precipitationMm}
                    </p>
                    <p className="text-[9px] font-mono text-slate-500 dark:text-slate-400">
                      {d.date.slice(8)}/{d.date.slice(5, 7)}
                    </p>
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 py-3">
              {weatherLoading ? 'Memuat radar BMKG...' : weatherError || 'Data cuaca offline.'}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono pt-2 border-t border-slate-200 dark:border-[#1E3440]">
            <button
              type="button"
              onClick={() => onOpenLocation('gps')}
              className="font-bold text-[#0C4A5E] dark:text-[#38BDF8] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <MapPin className="w-3 h-3" aria-hidden="true" />
              Lokasi
            </button>
            <button
              type="button"
              onClick={() => onOpenLocation('bmkg')}
              className="font-semibold text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
            >
              BMKG
            </button>
            <a
              href={buildGoogleMapsExternalUrl(block.latitude, block.longitude)}
              target="_blank"
              rel="noopener noreferrer"
              className="text-slate-500 dark:text-slate-400 hover:underline inline-flex items-center gap-0.5"
            >
              Maps
              <ExternalLink className="w-2.5 h-2.5" aria-hidden="true" />
            </a>
            {weatherSyncedAt && (
              <span className="text-slate-400 dark:text-slate-500">{weatherSyncedAt}</span>
            )}
          </div>
        </div>
      </section>

      {/* 2. SHARP TELEMETRY STRIP + 3-SLOT QUICK ACTION DOCK */}
      <section className="grid grid-cols-2 lg:grid-cols-12 gap-2.5 items-stretch">
        <div className="lg:col-span-3 rounded-md border border-slate-300 dark:border-[#1E3440] bg-white dark:bg-[#0D1A22] px-3.5 py-2.5 flex flex-col justify-center">
          <p className="text-[10px] font-mono uppercase text-slate-500 dark:text-slate-400">
            {isMandorView ? 'Akses Blok' : 'Laba Bersih'}
          </p>
          {isMandorView ? (
            <p className="text-sm font-extrabold font-mono text-[#0C4A5E] dark:text-[#38BDF8]">
              Mode Mandor
            </p>
          ) : (
            <p
              className={`text-sm sm:text-base font-extrabold font-mono tabular-nums truncate ${
                financials.netProfitIdr >= 0
                  ? 'text-emerald-700 dark:text-emerald-300'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatIdr(financials.netProfitIdr)}
            </p>
          )}
          {!isMandorView && (
            <p className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
              HPP {formatIdr(financials.hppPerKgGreenBean)}/kg
            </p>
          )}
        </div>

        <div className="lg:col-span-3 rounded-md border border-slate-300 dark:border-[#1E3440] bg-white dark:bg-[#0D1A22] px-3.5 py-2.5 flex flex-col justify-center space-y-1">
          <div className="flex items-center justify-between gap-1 text-[10px] font-mono">
            <span className="uppercase text-slate-500 dark:text-slate-400">Pupuk</span>
            <span className="font-bold tabular-nums text-[#0C4A5E] dark:text-[#38BDF8]">
              {fertilizerProgressPct}%
            </span>
          </div>
          <div className="grid grid-cols-10 gap-0.5 h-2">
            {Array.from({ length: 10 }).map((_, i) => (
              <span
                key={i}
                className={`rounded-[1px] ${
                  fertilizerProgressPct >= (i + 1) * 10
                    ? 'bg-[#0C4A5E] dark:bg-[#38BDF8]'
                    : 'bg-slate-200 dark:bg-[#192D38]'
                }`}
              />
            ))}
          </div>
          <p className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 truncate">
            {formatNumber(realizedChemKg, 0)} / {formatNumber(grandTotalChemKg, 0)} kg
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('kebun')}
          className="lg:col-span-2 rounded-md border border-slate-300 dark:border-[#1E3440] bg-white dark:bg-[#0D1A22] px-3 py-2.5 text-left hover:border-[#0C4A5E] dark:hover:border-[#38BDF8] hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-[#0C4A5E] dark:text-[#38BDF8]">
            <FlaskConical className="w-4 h-4" aria-hidden="true" />
            <ArrowUpRight className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
          </div>
          <p className="text-xs font-bold text-slate-900 dark:text-white mt-1">Kebun &amp; Pupuk</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('dokter')}
          className="lg:col-span-2 rounded-md border border-slate-300 dark:border-[#1E3440] bg-white dark:bg-[#0D1A22] px-3 py-2.5 text-left hover:border-[#0C4A5E] dark:hover:border-[#38BDF8] hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-[#0C4A5E] dark:text-[#38BDF8]">
            <Stethoscope className="w-4 h-4" aria-hidden="true" />
            <span className="font-mono text-[10px] font-bold">
              {activeFieldLogsCount > 0 ? `${activeFieldLogsCount} aktif` : 'OK'}
            </span>
          </div>
          <p className="text-xs font-bold text-slate-900 dark:text-white mt-1">Dokter Kopi</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('panen')}
          className="col-span-2 lg:col-span-2 rounded-md border border-slate-300 dark:border-[#1E3440] bg-white dark:bg-[#0D1A22] px-3 py-2.5 text-left hover:border-[#0C4A5E] dark:hover:border-[#38BDF8] hover:-translate-y-0.5 transition-all cursor-pointer flex flex-col justify-between"
        >
          <div className="flex items-center justify-between text-[#0C4A5E] dark:text-[#38BDF8]">
            <Coins className="w-4 h-4" aria-hidden="true" />
            <ArrowUpRight className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
          </div>
          <p className="text-xs font-bold text-slate-900 dark:text-white mt-1">Panen &amp; Kas</p>
        </button>
      </section>

      {/* 3. ASYMMETRIC TELEMETRY GRID (8 / 4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
        {/* LEFT 8 cols: Interactive Tabbed Chart Deck + Monospace Dispatch + Phenology */}
        <div className="lg:col-span-8 space-y-3.5 min-w-0">
          {/* Interactive Tabbed Plot Console */}
          <section className="rounded-lg border border-slate-300 dark:border-[#1E3440] bg-white dark:bg-[#0D1A22] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-[#1E3440]">
              <div className="min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-wider text-[#0C4A5E] dark:text-[#38BDF8]">
                  Plot Data · {periodLabel}
                </p>
                <p className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 truncate">
                  {chartTab === 'tonase'
                    ? `${formatNumber(financials.totalCherryKg, 0)} kg Cherry → ${formatNumber(financials.totalGreenBeanKg, 1)} kg Green Bean`
                    : `Masuk ${formatIdr(financials.totalIncomeIdr)} · Keluar ${formatIdr(financials.totalExpenseIdr)}`}
                </p>
              </div>

              <div className="inline-flex items-center p-0.5 rounded-sm bg-slate-100 dark:bg-[#081217] border border-slate-200 dark:border-[#1E3440]">
                <button
                  type="button"
                  onClick={() => setChartTab('tonase')}
                  className={`px-3 py-1 rounded-xs text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                    chartTab === 'tonase'
                      ? 'bg-[#0C4A5E] dark:bg-[#38BDF8] text-white dark:text-[#06131A]'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Tonase
                </button>
                {!isMandorView && (
                  <button
                    type="button"
                    onClick={() => setChartTab('kas')}
                    className={`px-3 py-1 rounded-xs text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                      chartTab === 'kas'
                        ? 'bg-[#0C4A5E] dark:bg-[#38BDF8] text-white dark:text-[#06131A]'
                        : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    Arus Kas
                  </button>
                )}
              </div>
            </div>

            {chartTab === 'tonase' || isMandorView ? (
              <DualBarChart
                data={financials.monthlySeries.map((m) => ({
                  label: m.label,
                  primary: m.cherryKg,
                  secondary: m.greenBeanKg,
                }))}
                primaryLabel="Cherry Segar (kg)"
                secondaryLabel="Green Bean 12,5% (kg)"
                primaryColor="#0C4A5E"
                secondaryColor="#38BDF8"
                unit="kg"
              />
            ) : (
              <DualBarChart
                data={financials.monthlySeries.map((m) => ({
                  label: m.label,
                  primary: m.incomeIdr,
                  secondary: m.expenseIdr,
                }))}
                primaryLabel="Pemasukan (Rp)"
                secondaryLabel="Pengeluaran (Rp)"
                primaryColor="#0D9488"
                secondaryColor="#F59E0B"
                isCurrency
              />
            )}
          </section>

          {/* Phenology Telemetry Strip (Profesional) */}
          {detailMode === 'profesional' && (
            <section className="rounded-lg border border-slate-300 dark:border-[#1E3440] bg-white dark:bg-[#0D1A22] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-wider text-[#0C4A5E] dark:text-[#38BDF8]">
                    Fenologi · Umur {ageYears} thn ({ageClassLabel}) · pH {formatNumber(block.soilPh ?? 5.6, 1)}
                  </p>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Fase Agronomi Kopi
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={onToggleShowAllPhenology}
                  className="text-[11px] font-mono font-bold text-[#0C4A5E] dark:text-[#38BDF8] hover:underline cursor-pointer"
                >
                  {showAllPhenology ? 'Ringkas' : 'Semua 4 Fase'}
                </button>
              </div>

              {!showAllPhenology ? (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    {phenologyStages.map((stage, idx) => {
                      const isCurrent = stage.activeMonths.includes(currentMonth);
                      const isSelected = activePhenologyStage.id === stage.id;
                      return (
                        <button
                          key={stage.id}
                          type="button"
                          onClick={() => onSelectPhenology(stage.id)}
                          className={`px-2.5 py-2 rounded-sm border text-left transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-[#0C4A5E] dark:bg-[#38BDF8] text-white dark:text-[#06131A] border-[#0C4A5E] dark:border-[#38BDF8]'
                              : 'bg-slate-50 dark:bg-[#081217] border-slate-200 dark:border-[#1E3440] text-slate-700 dark:text-slate-300'
                          }`}
                        >
                          <p className="font-mono text-[10px] font-bold">
                            F{idx + 1} · {stage.monthWindow}
                          </p>
                          <p className="text-[10px] truncate opacity-90">
                            {isCurrent ? 'Aktif' : stage.phaseLabel.replace(/^\d+\.\s*/, '')}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-200 dark:border-[#1E3440]">
                    <p className="text-slate-600 dark:text-slate-300 leading-snug">
                      <strong className="text-slate-900 dark:text-white block mb-0.5">
                        {activePhenologyStage.phaseLabel}
                      </strong>
                      {activePhenologyStage.physiologicalFocus}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 leading-snug">
                      <strong className="text-slate-900 dark:text-white block mb-0.5">
                        Tindakan Disarankan
                      </strong>
                      {activePhenologyStage.recommendedAction}
                    </p>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  {phenologyStages.map((stage) => (
                    <div
                      key={stage.id}
                      className="p-2.5 rounded-sm bg-slate-50 dark:bg-[#081217] border border-slate-200 dark:border-[#1E3440] space-y-0.5"
                    >
                      <p className="font-bold text-[#0C4A5E] dark:text-[#38BDF8]">
                        {stage.phaseLabel} · <span className="font-mono">{stage.monthWindow}</span>
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">{stage.recommendedAction}</p>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Monospace Dispatch Log (Announcements) */}
          <section
            aria-label="Papan Pengumuman dan Jadwal Kelompok Tani"
            className="rounded-lg border border-slate-300 dark:border-[#1E3440] bg-white dark:bg-[#0D1A22] p-4 space-y-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-[#1E3440]">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-[#0C4A5E] dark:text-[#38BDF8]">
                  Siaran {coopSettings.coopName}
                  {memberGroupLabel && !showOtherGroupAnn ? ` · ${memberGroupLabel}` : ''}
                </p>
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Pengumuman &amp; Jadwal
                  {unreadAnnCount > 0 && (
                    <span className="ml-2 font-mono text-[11px] text-rose-600 dark:text-rose-400">
                      {unreadAnnCount} baru
                    </span>
                  )}
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                {unreadAnnCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onMarkAnnRead(targetedAnnouncementsIds)}
                    className="font-bold text-[#0C4A5E] dark:text-[#38BDF8] hover:underline cursor-pointer"
                  >
                    Baca semua
                  </button>
                )}
                {hiddenGroupAnnCount > 0 && (
                  <button
                    type="button"
                    onClick={onToggleOtherGroupAnn}
                    className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                  >
                    {showOtherGroupAnn ? 'Poktan saya' : `+${hiddenGroupAnnCount} lain`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleShowAllAnn}
                  className="text-slate-600 dark:text-slate-300 hover:underline cursor-pointer"
                >
                  {showAllAnn ? 'Ringkas' : 'Semua'}
                </button>
              </div>
            </div>

            {displayedAnnouncements.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400 py-3">
                Belum ada pengumuman untuk kelompok tani Anda.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1A2D38]">
                {displayedAnnouncements.map((ann) => {
                  const isUnread = !readSet.has(ann.id);
                  return (
                    <article key={ann.id} className="py-2.5 first:pt-0 last:pb-0 space-y-0.5">
                      <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                        <div className="flex items-center gap-2 text-slate-500 dark:text-slate-400">
                          <span
                            className={`font-bold uppercase ${
                              ann.category === 'penting'
                                ? 'text-rose-600 dark:text-rose-400'
                                : ann.category === 'jadwal'
                                  ? 'text-amber-600 dark:text-amber-300'
                                  : 'text-[#0C4A5E] dark:text-[#38BDF8]'
                            }`}
                          >
                            {ann.category}
                          </span>
                          {ann.eventDate && (
                            <span className="tabular-nums">{formatShortDate(ann.eventDate)}</span>
                          )}
                          {ann.targetGroup && <span className="truncate">{ann.targetGroup}</span>}
                        </div>
                        {isUnread ? (
                          <button
                            type="button"
                            onClick={() => onMarkAnnRead([ann.id])}
                            className="font-bold text-[#0C4A5E] dark:text-[#38BDF8] hover:underline cursor-pointer"
                          >
                            Tandai
                          </button>
                        ) : (
                          <span className="text-slate-400 dark:text-slate-500">OK</span>
                        )}
                      </div>
                      <h3 className={`text-xs sm:text-sm text-slate-900 dark:text-slate-100 ${isUnread ? 'font-bold' : 'font-semibold'}`}>
                        {ann.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">
                        {ann.body}
                      </p>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT 4 cols: Sticky Agenda + 4×3 Dues Matrix + Season Calendar */}
        <aside className="lg:col-span-4 space-y-3.5 lg:sticky lg:top-[4.25rem] min-w-0">
          {/* Agenda Queue */}
          <section className="rounded-lg border border-slate-300 dark:border-[#1E3440] bg-white dark:bg-[#0D1A22] p-3.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-xs font-mono font-bold uppercase tracking-wider text-[#0C4A5E] dark:text-[#38BDF8] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                Agenda ({upcomingReminders.length})
              </h2>
              <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                {activeFieldLogsCount} kasus
              </span>
            </div>

            {upcomingReminders.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Semua jadwal &amp; pemantauan aman terkendali.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 dark:divide-[#1A2D38]">
                {upcomingReminders.slice(0, 4).map((rem) => (
                  <li key={rem.id} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => onNavigateTab(rem.targetTab)}
                      className="min-w-0 text-left hover:underline cursor-pointer"
                    >
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {rem.title}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        {rem.subtitle}
                      </p>
                    </button>
                    <span
                      className={`font-mono tabular-nums text-[10px] font-bold shrink-0 ${
                        rem.urgency === 'overdue'
                          ? 'text-rose-600 dark:text-rose-400'
                          : rem.urgency === 'soon'
                            ? 'text-amber-600 dark:text-amber-300'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {rem.daysFromNow < 0
                        ? `-${Math.abs(rem.daysFromNow)}h`
                        : rem.daysFromNow === 0
                          ? 'H0'
                          : formatShortDate(rem.dueDateIso)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Compact LED Heatmap Dues Matrix */}
          <section
            aria-label="Status Iuran Kas Bulanan Saya"
            className="rounded-lg border border-slate-300 dark:border-[#1E3440] bg-white dark:bg-[#0D1A22] p-3.5 space-y-2.5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-wider text-[#0C4A5E] dark:text-[#38BDF8]">
                  Matriks Iuran · {currentYear}
                </p>
                <p className="text-sm font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                  {duesEval.paidMonthsCount}/12{' '}
                  <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400">
                    · {formatIdr(duesEval.totalPaidYearIdr)}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleAllDuesMonths}
                className="text-[10px] font-mono font-bold text-[#0C4A5E] dark:text-[#38BDF8] hover:underline cursor-pointer shrink-0"
              >
                {showAllDuesMonths ? '8 Bln' : '12 Bln'}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1">
              {dueCells.map((cell) => (
                <div
                  key={cell.month}
                  title={cell.note || undefined}
                  className={`py-1.5 rounded-xs text-center text-[10px] font-mono border ${
                    cell.state === 'paid'
                      ? 'bg-[#0C4A5E] dark:bg-[#38BDF8] border-[#0C4A5E] dark:border-[#38BDF8] text-white dark:text-[#06131A]'
                      : cell.state === 'waived'
                        ? 'bg-sky-50 dark:bg-sky-950/40 border-sky-300 dark:border-sky-800 text-sky-800 dark:text-sky-300'
                        : cell.state === 'overdue'
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-300'
                          : 'bg-slate-50 dark:bg-[#081217] border-slate-200 dark:border-[#1E3440] text-slate-500 dark:text-slate-400'
                  }`}
                >
                  <p className="font-bold">{cell.monthShortLabel}</p>
                  <p className="text-[9px] opacity-90">
                    {cell.state === 'paid'
                      ? 'Lunas'
                      : cell.state === 'waived'
                        ? 'Bebas'
                        : cell.state === 'overdue'
                          ? 'Tunggak'
                          : 'Belum'}
                  </p>
                </div>
              ))}
            </div>

            {duesEval.isArrears ? (
              <p className="text-[10px] font-mono text-amber-700 dark:text-amber-300 flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden="true" />
                <span>{duesEval.overdueMonths.length} bulan belum tercatat lunas.</span>
              </p>
            ) : (
              <p className="text-[10px] font-mono text-emerald-700 dark:text-emerald-300">
                Status: Nihil tunggakan.
              </p>
            )}
          </section>

          <SeasonCalendarCard
            block={block}
            fertilizations={fertilizations}
            fieldLogs={fieldLogs}
            weatherRegimeOverride={weather?.recommendedRegime}
            defaultOpen={false}
          />
        </aside>
      </div>
    </div>
  );
};
