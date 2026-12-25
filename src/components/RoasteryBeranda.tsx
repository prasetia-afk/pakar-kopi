import React from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  ChevronDown,
  ChevronUp,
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
import type {
  CoffeeBlock,
  CoopAnnouncement,
  CoopSettings,
  DetailMode,
  FertilizationLog,
  FieldLog,
  MainTabId,
  WeatherSummary,
} from '../types/coffee';
import type { LocationPickerTab } from './LocationPickerModal';

export interface BerandaThemeSharedProps {
  block: CoffeeBlock;
  heroSrc: string;
  heroAlt: string;
  heroImgError: boolean;
  onHeroImgError: () => void;
  cultivarName: string;
  cultivarPotentialKgHa: number;
  coopSettings: CoopSettings;
  detailMode: DetailMode;
  isMandorView: boolean;
  currentYear: number;
  currentMonth: number;
  availableYears: number[];
  periodYear: number | 'all';
  onPeriodYearChange: (y: number | 'all') => void;
  periodLabel: string;
  financials: {
    totalCherryKg: number;
    totalGreenBeanKg: number;
    avgRedCherryPercent: number;
    yieldGreenBeanKgPerHa: number;
    netProfitIdr: number;
    hppPerKgGreenBean: number;
    totalIncomeIdr: number;
    totalExpenseIdr: number;
    monthlySeries: Array<{
      label: string;
      cherryKg: number;
      greenBeanKg: number;
      incomeIdr: number;
      expenseIdr: number;
    }>;
  };
  realizedChemKg: number;
  grandTotalChemKg: number;
  fertilizerProgressPct: number;
  activeFieldLogsCount: number;
  upcomingReminders: Array<{
    id: string;
    title: string;
    subtitle: string;
    dueDateIso: string;
    daysFromNow: number;
    urgency: 'overdue' | 'soon' | 'upcoming';
    targetTab: MainTabId;
  }>;
  weather: WeatherSummary | null;
  weatherLoading: boolean;
  weatherError: string | null;
  weatherSyncedAt: string | null;
  weatherRegimeLabel: string;
  onRefreshWeather: () => void;
  onOpenLocation: (tab: LocationPickerTab, mapView?: 'osm' | 'google_sat') => void;
  fertilizations: FertilizationLog[];
  fieldLogs: FieldLog[];
  announcements: CoopAnnouncement[];
  displayedAnnouncements: CoopAnnouncement[];
  targetedAnnouncementsIds: string[];
  unreadAnnCount: number;
  readSet: Set<string>;
  showAllAnn: boolean;
  onToggleShowAllAnn: () => void;
  showOtherGroupAnn: boolean;
  onToggleOtherGroupAnn: () => void;
  hiddenGroupAnnCount: number;
  memberGroupLabel: string;
  onMarkAnnRead: (ids: string[]) => void;
  duesEval: {
    paidMonthsCount: number;
    waivedMonthsCount: number;
    totalPaidYearIdr: number;
    isArrears: boolean;
    overdueMonths: number[];
    cells: Array<{
      month: number;
      monthShortLabel: string;
      state: 'paid' | 'waived' | 'overdue' | 'unpaid' | string;
      note?: string;
    }>;
  };
  showAllDuesMonths: boolean;
  onToggleAllDuesMonths: () => void;
  phenologyStages: Array<{
    id: string;
    phaseLabel: string;
    monthWindow: string;
    activeMonths: number[];
    physiologicalFocus: string;
    recommendedAction: string;
  }>;
  activePhenologyStage: {
    id: string;
    phaseLabel: string;
    monthWindow: string;
    physiologicalFocus: string;
    recommendedAction: string;
  };
  onSelectPhenology: (id: string) => void;
  showAllPhenology: boolean;
  onToggleShowAllPhenology: () => void;
  ageYears: number;
  ageClassLabel: string;
  onNavigateTab: (tab: MainTabId) => void;
  onQuickHarvest: () => void;
  onEditBlock: () => void;
  onOpenPocketGuide?: () => void;
  isTonaseChartOpen: boolean;
  onToggleTonaseChart: () => void;
  isCashChartOpen: boolean;
  onToggleCashChart: () => void;
}

export const RoasteryBeranda: React.FC<BerandaThemeSharedProps> = ({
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
  isTonaseChartOpen,
  onToggleTonaseChart,
  isCashChartOpen,
  onToggleCashChart,
}) => {
  const dueCells = showAllDuesMonths ? duesEval.cells : duesEval.cells.slice(-4);
  const rainMax = Math.max(
    1,
    ...(weather?.days.map((d) => d.precipitationMm) || [1])
  );

  return (
    <div className="space-y-7">
      {/* 1. INDIE ROASTERY ZINE MASTHEAD — Asymmetric Photo Plate + Unboxed Editorial Title */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#D8C9B5] dark:border-[#3A2B22] text-[11px] text-[#7B6251] dark:text-[#C5AE9B]">
          <p className="italic font-display">
            Edisi Kebun · {block.villageName || 'Kebun Kopi Binaan'} · {block.farmerGroup || coopSettings.coopName}
          </p>
          <div className="flex items-center gap-2 font-mono tabular-nums">
            <span className="text-[#7B6251] dark:text-[#C5AE9B]">Periode:</span>
            <select
              aria-label="Pilih periode tahun kinerja blok"
              value={String(periodYear)}
              onChange={(e) => {
                const v = e.target.value;
                onPeriodYearChange(v === 'all' ? 'all' : Number(v));
              }}
              className="min-h-[28px] px-2 py-0.5 rounded-sm border border-[#C9B9A3] dark:border-[#49382E] bg-[#FFFDF8] dark:bg-[#1E1612] text-[11px] font-mono font-semibold text-[#241812] dark:text-[#F5ECE2]"
            >
              {availableYears.length === 0 && (
                <option value={String(currentYear)}>Tahun {currentYear}</option>
              )}
              {availableYears.map((y) => (
                <option key={y} value={String(y)}>
                  Tahun {y}
                </option>
              ))}
              <option value="all">Semua Tahun</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-stretch">
          {/* Left: Clean Book-Plate Photography */}
          <div className="lg:col-span-7 relative overflow-hidden rounded-lg bg-[#2C160C] min-h-[250px] sm:min-h-[310px] shadow-[0_14px_34px_-16px_rgba(36,24,18,0.45)]">
            {!heroImgError && (
              <img
                src={heroSrc}
                alt={heroAlt}
                referrerPolicy="no-referrer"
                onError={onHeroImgError}
                className="w-full h-full object-cover absolute inset-0"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-b from-[#1A0E08]/68 via-[#1A0E08]/15 to-[#1A0E08]/90" />
            <div className="relative z-10 h-full p-4 sm:p-5 flex flex-col justify-between">
              <div className="flex items-center justify-between gap-2 text-[11px] font-mono font-semibold text-[#FFFDF8]">
                <span className="drop-shadow-sm">{cultivarName}</span>
                <span className="tabular-nums drop-shadow-sm shrink-0">{block.elevationMdpl} mdpl</span>
              </div>
              <div className="flex flex-wrap items-end justify-between gap-3">
                <p className="text-xs italic font-display text-[#F5ECE2]/95 max-w-md leading-snug">
                  {formatNumber(block.areaHa, 2)} ha · {formatNumber(block.treeCount, 0)} pokok · Naungan{' '}
                  {block.shadePercent ?? 30}% · Potensi {formatNumber(cultivarPotentialKgHa, 0)} kg/ha
                </p>
                {!isMandorView && (
                  <button
                    type="button"
                    onClick={onEditBlock}
                    className="text-[11px] font-semibold text-[#E8B685] hover:text-white underline underline-offset-4 cursor-pointer whitespace-nowrap"
                  >
                    Ubah Profil Blok
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Right: Pure Editorial Masthead Copy & 3-Slot Quick Ticket */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-5 py-1">
            <div className="space-y-3">
              <p className="text-[11px] font-mono tracking-wider uppercase text-[#8B5A3C] dark:text-[#D49A6A]">
                Catatan Utama · Blok Aktif
              </p>
              <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#241812] dark:text-[#F5ECE2] leading-[1.08] tracking-tight text-balance">
                {block.blockName}
              </h1>
              <p className="text-xs sm:text-sm text-[#5B4638] dark:text-[#C5AE9B] leading-relaxed">
                {activeFieldLogsCount > 0
                  ? `${activeFieldLogsCount} kasus lapangan sedang dipantau. `
                  : 'Kondisi blok terpantau aman. '}
                {weather
                  ? `Curah hujan 5 hari ke depan ${weather.total5DayRainMm} mm (${weatherRegimeLabel}).`
                  : `Regime cuaca saat ini: ${weatherRegimeLabel}.`}
              </p>
            </div>

            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={onQuickHarvest}
                  className="min-h-[44px] px-5 py-2.5 rounded-sm bg-[#5C2D16] dark:bg-[#E0A16A] text-[#FFFDF8] dark:text-[#1A110C] text-xs sm:text-sm font-bold hover:opacity-92 transition-opacity inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Catat Panen (&lt;30 Detik)
                </button>
                {onOpenPocketGuide && (
                  <button
                    type="button"
                    onClick={onOpenPocketGuide}
                    className="min-h-[44px] px-3.5 py-2 rounded-sm border border-[#C9B9A3] dark:border-[#49382E] text-[#3F2E23] dark:text-[#E5D7C8] text-xs font-semibold hover:bg-[#EFE7DA] dark:hover:bg-[#261B15] transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <BookOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    Panduan Saku
                  </button>
                )}
              </div>

              {/* Quick navigation ticket strip — unboxed horizontal rules */}
              <div className="grid grid-cols-3 border-y border-dashed border-[#D3C3AE] dark:border-[#3E2F26] divide-x divide-dashed divide-[#D3C3AE] dark:divide-[#3E2F26]">
                <button
                  type="button"
                  onClick={() => onNavigateTab('kebun')}
                  className="py-2.5 px-2 text-left hover:bg-[#EFE7DA]/70 dark:hover:bg-[#261B15]/70 transition-colors cursor-pointer space-y-0.5"
                >
                  <FlaskConical className="w-3.5 h-3.5 text-[#8B5A3C] dark:text-[#E0A16A]" aria-hidden="true" />
                  <p className="font-display font-bold text-xs text-[#241812] dark:text-[#F5ECE2]">Pupuk</p>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('dokter')}
                  className="py-2.5 px-2 text-left hover:bg-[#EFE7DA]/70 dark:hover:bg-[#261B15]/70 transition-colors cursor-pointer space-y-0.5"
                >
                  <Stethoscope className="w-3.5 h-3.5 text-[#8B5A3C] dark:text-[#E0A16A]" aria-hidden="true" />
                  <p className="font-display font-bold text-xs text-[#241812] dark:text-[#F5ECE2]">Dokter</p>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateTab('panen')}
                  className="py-2.5 px-2 text-left hover:bg-[#EFE7DA]/70 dark:hover:bg-[#261B15]/70 transition-colors cursor-pointer space-y-0.5"
                >
                  <Coins className="w-3.5 h-3.5 text-[#8B5A3C] dark:text-[#E0A16A]" aria-hidden="true" />
                  <p className="font-display font-bold text-xs text-[#241812] dark:text-[#F5ECE2]">Panen &amp; Kas</p>
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 2. UNBOXED OVERSIZED TYPOGRAPHIC METRIC LEDGER (Annual-report style) */}
      <section
        aria-label="Ringkasan Kinerja Blok"
        className="border-y border-[#D8C9B5] dark:border-[#3A2B22] py-5 grid grid-cols-2 lg:grid-cols-4 gap-y-5 lg:gap-y-0 lg:divide-x lg:divide-[#D8C9B5] lg:dark:divide-[#3A2B22]"
      >
        <div className="pr-4 lg:pr-6 space-y-1">
          <p className="text-[11px] italic font-display text-[#8B5A3C] dark:text-[#D49A6A]">
            Green Bean (12,5% KA)
          </p>
          <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums text-[#241812] dark:text-[#F5ECE2] leading-none">
            {formatNumber(financials.totalGreenBeanKg, 1)}{' '}
            <span className="text-sm font-normal text-[#7B6251] dark:text-[#B8A393]">kg</span>
          </p>
          <p className="text-[11px] font-mono tabular-nums text-[#6E5646] dark:text-[#B8A393]">
            Cherry {formatNumber(financials.totalCherryKg, 0)} kg · Merah {financials.avgRedCherryPercent}%
          </p>
        </div>

        <div className="pl-2 lg:px-6 space-y-1">
          <p className="text-[11px] italic font-display text-[#8B5A3C] dark:text-[#D49A6A]">
            Produktivitas Lahan
          </p>
          <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums text-[#5C2D16] dark:text-[#E8B685] leading-none">
            {formatNumber(financials.yieldGreenBeanKgPerHa, 0)}{' '}
            <span className="text-sm font-normal text-[#7B6251] dark:text-[#B8A393]">kg/ha</span>
          </p>
          <p className="text-[11px] font-mono tabular-nums text-[#6E5646] dark:text-[#B8A393]">
            Potensi {formatNumber(cultivarPotentialKgHa, 0)} kg/ha
          </p>
        </div>

        <div className="pr-4 lg:px-6 space-y-1">
          {isMandorView ? (
            <>
              <p className="text-[11px] italic font-display text-[#8B5A3C] dark:text-[#D49A6A]">
                Akses Blok
              </p>
              <p className="font-display text-2xl font-bold text-[#241812] dark:text-[#F5ECE2] leading-none">
                Mode Mandor
              </p>
              <p className="text-[11px] text-[#6E5646] dark:text-[#B8A393]">
                Data kas pemilik disembunyikan
              </p>
            </>
          ) : (
            <>
              <p className="text-[11px] italic font-display text-[#8B5A3C] dark:text-[#D49A6A]">
                Laba Bersih
              </p>
              <p
                className={`font-display text-xl sm:text-2xl font-bold tabular-nums leading-tight ${
                  financials.netProfitIdr >= 0
                    ? 'text-[#2D6A4F] dark:text-emerald-300'
                    : 'text-rose-700 dark:text-rose-400'
                }`}
              >
                {formatIdr(financials.netProfitIdr)}
              </p>
              <p className="text-[11px] font-mono tabular-nums text-[#6E5646] dark:text-[#B8A393]">
                HPP {formatIdr(financials.hppPerKgGreenBean)} / kg GB
              </p>
            </>
          )}
        </div>

        <div className="pl-2 lg:pl-6 space-y-1.5">
          <p className="text-[11px] italic font-display text-[#8B5A3C] dark:text-[#D49A6A]">
            Realisasi Pupuk
          </p>
          <p className="font-display text-2xl sm:text-3xl font-bold tabular-nums text-[#241812] dark:text-[#F5ECE2] leading-none">
            {fertilizerProgressPct}%
          </p>
          <div className="h-1 w-full bg-[#E5D8C5] dark:bg-[#342720] overflow-hidden">
            <div
              className="h-full bg-[#5C2D16] dark:bg-[#E0A16A] transition-all duration-300"
              style={{ width: `${fertilizerProgressPct}%` }}
            />
          </div>
          <p className="text-[11px] font-mono tabular-nums text-[#6E5646] dark:text-[#B8A393]">
            {formatNumber(realizedChemKg, 0)} / {formatNumber(grandTotalChemKg, 0)} kg
          </p>
        </div>
      </section>

      {/* 3. OPEN BROADSHEET: Newspaper Announcements (Left) + Dues Receipt & Weather Postcard (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
        {/* LEFT 7 cols: Newspaper Dispatch + Agenda */}
        <div className="lg:col-span-7 space-y-6">
          <section aria-label="Papan Pengumuman dan Jadwal Kelompok Tani" className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2 pb-2 border-b-2 border-[#241812] dark:border-[#E0A16A]">
              <div>
                <p className="text-[11px] italic font-display text-[#8B5A3C] dark:text-[#D49A6A]">
                  Warta {coopSettings.coopName}
                  {memberGroupLabel && !showOtherGroupAnn ? ` · ${memberGroupLabel}` : ''}
                </p>
                <h2 className="font-display text-lg sm:text-xl font-bold text-[#241812] dark:text-[#F5ECE2]">
                  Pengumuman &amp; Jadwal Kebun
                  {unreadAnnCount > 0 && (
                    <span className="ml-2 font-mono text-xs font-semibold text-[#A0522D] dark:text-[#E8B685]">
                      ({unreadAnnCount} baru)
                    </span>
                  )}
                </h2>
              </div>

              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                {unreadAnnCount > 0 && (
                  <button
                    type="button"
                    onClick={() => onMarkAnnRead(targetedAnnouncementsIds)}
                    className="font-semibold text-[#5C2D16] dark:text-[#E8B685] hover:underline cursor-pointer"
                  >
                    Tandai semua dibaca
                  </button>
                )}
                {hiddenGroupAnnCount > 0 && (
                  <button
                    type="button"
                    onClick={onToggleOtherGroupAnn}
                    className="font-semibold text-[#6E5646] dark:text-[#C5AE9B] hover:underline cursor-pointer"
                  >
                    {showOtherGroupAnn ? 'Khusus Poktan Saya' : `Poktan lain (+${hiddenGroupAnnCount})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={onToggleShowAllAnn}
                  className="font-semibold text-[#6E5646] dark:text-[#C5AE9B] hover:underline cursor-pointer"
                >
                  {showAllAnn ? 'Ringkas' : 'Semua'}
                </button>
              </div>
            </div>

            {displayedAnnouncements.length === 0 ? (
              <p className="py-5 text-xs italic text-[#7B6251] dark:text-[#B8A393] border-b border-dashed border-[#D3C3AE] dark:border-[#3E2F26]">
                Belum ada pengumuman baru dari pengurus {coopSettings.coopName}.
              </p>
            ) : (
              <div className="divide-y divide-dotted divide-[#C9B9A3] dark:divide-[#3E2F26]">
                {displayedAnnouncements.map((ann) => {
                  const isUnread = !readSet.has(ann.id);
                  return (
                    <article key={ann.id} className="py-3.5 first:pt-1 space-y-1">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2 text-[#7B6251] dark:text-[#B8A393]">
                          <span
                            className={`font-semibold ${
                              ann.category === 'penting'
                                ? 'text-rose-700 dark:text-rose-400'
                                : ann.category === 'jadwal'
                                  ? 'text-[#8B5A3C] dark:text-[#E8B685]'
                                  : 'text-[#2D6A4F] dark:text-emerald-300'
                            }`}
                          >
                            {ann.category === 'penting'
                              ? 'Penting'
                              : ann.category === 'jadwal'
                                ? 'Jadwal'
                                : 'Info'}
                          </span>
                          {ann.targetGroup && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{ann.targetGroup}</span>
                            </>
                          )}
                          {ann.eventDate && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">{formatShortDate(ann.eventDate)}</span>
                            </>
                          )}
                        </div>
                        {isUnread ? (
                          <button
                            type="button"
                            onClick={() => onMarkAnnRead([ann.id])}
                            className="text-[10px] font-semibold text-[#5C2D16] dark:text-[#E8B685] underline cursor-pointer"
                          >
                            Tandai dibaca
                          </button>
                        ) : (
                          <span className="text-[10px] text-[#8E7968] dark:text-[#8E7A6B]">Dibaca</span>
                        )}
                      </div>
                      <h3 className={`font-display text-base leading-snug text-[#241812] dark:text-[#F5ECE2] ${isUnread ? 'font-bold' : 'font-semibold'}`}>
                        {ann.title}
                      </h3>
                      <p className="text-xs text-[#4A382B] dark:text-[#D9C7B6] leading-relaxed">
                        {ann.body}
                      </p>
                      {ann.location && (
                        <p className="text-[11px] italic text-[#7B6251] dark:text-[#B8A393]">
                          Lokasi: {ann.location}
                        </p>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          {/* Compact Agenda Margin List */}
          <section className="pt-4 border-t border-dashed border-[#D3C3AE] dark:border-[#3E2F26] space-y-2">
            <h3 className="font-display font-bold text-sm text-[#241812] dark:text-[#F5ECE2] flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#8B5A3C] dark:text-[#E0A16A]" aria-hidden="true" />
              Agenda &amp; Pengingat ({upcomingReminders.length})
            </h3>
            {upcomingReminders.length === 0 ? (
              <p className="text-xs text-[#6E5646] dark:text-[#B8A393]">
                Tidak ada pengingat mendesak minggu ini.
              </p>
            ) : (
              <ul className="divide-y divide-dotted divide-[#DED2C0] dark:divide-[#342720]">
                {upcomingReminders.slice(0, 4).map((rem) => (
                  <li key={rem.id} className="py-2 flex items-center justify-between gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => onNavigateTab(rem.targetTab)}
                      className="min-w-0 text-left hover:underline cursor-pointer"
                    >
                      <span className="font-semibold text-[#241812] dark:text-[#F5ECE2]">{rem.title}</span>
                      <span className="block text-[11px] text-[#6E5646] dark:text-[#B8A393] truncate">
                        {rem.subtitle}
                      </span>
                    </button>
                    <span
                      className={`font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                        rem.urgency === 'overdue'
                          ? 'text-rose-700 dark:text-rose-400'
                          : rem.urgency === 'soon'
                            ? 'text-[#A0522D] dark:text-[#E8B685]'
                            : 'text-[#6E5646] dark:text-[#B8A393]'
                      }`}
                    >
                      {rem.daysFromNow < 0
                        ? `Lewat ${Math.abs(rem.daysFromNow)}h`
                        : rem.daysFromNow === 0
                          ? 'Hari ini'
                          : formatShortDate(rem.dueDateIso)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        {/* RIGHT 5 cols: Coffee Receipt Dues Card + Weather Postcard */}
        <div className="lg:col-span-5 space-y-6">
          {/* Weather Postcard — always live & crisp */}
          <section className="rounded-md border border-[#D8C9B5] dark:border-[#3A2B22] bg-[#FFFDF8] dark:bg-[#1B1410] p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-mono uppercase tracking-wider text-[#8B5A3C] dark:text-[#D49A6A]">
                  Kartu Cuaca Lahan · 5 Hari
                </p>
                <h2 className="font-display text-base font-bold text-[#241812] dark:text-[#F5ECE2] flex items-center gap-1.5">
                  {block.weatherRegime === 'hujan_lebat' ? (
                    <CloudRain className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" aria-hidden="true" />
                  ) : block.weatherRegime === 'kemarau' ? (
                    <ThermometerSun className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
                  ) : (
                    <Sun className="w-4 h-4 text-[#8B5A3C] dark:text-[#E0A16A] shrink-0" aria-hidden="true" />
                  )}
                  <span className="truncate">{weatherRegimeLabel}</span>
                </h2>
                <p className="text-[11px] font-mono tabular-nums text-[#7B6251] dark:text-[#B8A393] truncate">
                  {Number(block.latitude || 0).toFixed(3)}, {Number(block.longitude || 0).toFixed(3)}
                  {weatherSyncedAt ? ` · ${weatherSyncedAt}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={onRefreshWeather}
                disabled={weatherLoading}
                aria-label="Segarkan prakiraan cuaca real-time"
                className="w-8 h-8 rounded-sm border border-[#D3C3AE] dark:border-[#49382E] flex items-center justify-center text-[#5C2D16] dark:text-[#E8B685] hover:bg-[#F5EFE6] dark:hover:bg-[#261B15] disabled:opacity-50 cursor-pointer shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {weather && (
              <div className="grid grid-cols-5 gap-1.5 pt-1">
                {weather.days.map((d) => {
                  const pct = Math.max(8, Math.round((d.precipitationMm / rainMax) * 100));
                  return (
                    <div
                      key={d.date}
                      title={d.weatherDesc || undefined}
                      className="text-center space-y-1 py-1 border-t border-dotted border-[#DED2C0] dark:border-[#342720]"
                    >
                      <p className="text-[10px] font-mono text-[#7B6251] dark:text-[#B8A393]">
                        {d.date.slice(5)}
                      </p>
                      <div className="h-8 flex items-end justify-center">
                        <span
                          className="w-2.5 rounded-t-[2px] bg-[#8B5A3C]/70 dark:bg-[#E0A16A]/80 block"
                          style={{ height: `${pct}%` }}
                        />
                      </div>
                      <p className="text-[10px] font-mono font-bold tabular-nums text-[#241812] dark:text-[#F5ECE2]">
                        {d.precipitationMm} mm
                      </p>
                      <p className="text-[9px] font-mono text-[#7B6251] dark:text-[#B8A393]">
                        {Math.round(d.tempMin)}–{Math.round(d.tempMax)}°
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            {weatherError && (
              <p className="text-[11px] text-amber-800 dark:text-amber-300">
                Mode manual kebun ({weatherRegimeLabel}). {weatherError}
              </p>
            )}

            {weather && (
              <p className="text-[11px] text-[#5B4638] dark:text-[#C5AE9B] leading-snug pt-1 border-t border-dotted border-[#DED2C0] dark:border-[#342720]">
                {weather.advisory}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => onOpenLocation('gps')}
                  className="font-semibold text-[#5C2D16] dark:text-[#E8B685] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <MapPin className="w-3 h-3" aria-hidden="true" />
                  Lokasi
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLocation('map', 'google_sat')}
                  className="font-semibold text-[#6E5646] dark:text-[#C5AE9B] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Layers className="w-3 h-3" aria-hidden="true" />
                  Satelit
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLocation('bmkg')}
                  className="font-semibold text-[#6E5646] dark:text-[#C5AE9B] hover:underline cursor-pointer"
                >
                  BMKG
                </button>
              </div>
              <a
                href={buildGoogleMapsExternalUrl(block.latitude, block.longitude)}
                target="_blank"
                rel="noopener noreferrer"
                className="text-[#7B6251] dark:text-[#B8A393] hover:underline inline-flex items-center gap-1"
              >
                <ExternalLink className="w-3 h-3" aria-hidden="true" />
                Maps
              </a>
            </div>
          </section>

          {/* Dues Stamp Receipt */}
          <section
            aria-label="Status Iuran Kas Bulanan Saya"
            className="border-y-2 border-dashed border-[#C9B9A3] dark:border-[#49382E] bg-[#FFFDF8] dark:bg-[#1B1410] px-4 py-4 space-y-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-wider text-[#8B5A3C] dark:text-[#E0A16A]">
                  Struk Iuran · {currentYear}
                </p>
                <h2 className="font-display text-base font-bold text-[#241812] dark:text-[#F5ECE2]">
                  {duesEval.paidMonthsCount} / 12 Bulan Lunas
                </h2>
                <p className="text-[11px] font-mono tabular-nums text-[#6E5646] dark:text-[#B8A393]">
                  Total {formatIdr(duesEval.totalPaidYearIdr)} · Tempo tgl {coopSettings.dueDayOfMonth}
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleAllDuesMonths}
                className="text-[11px] font-semibold text-[#5C2D16] dark:text-[#E8B685] underline cursor-pointer shrink-0"
              >
                {showAllDuesMonths ? 'Ringkas' : '12 Bulan'}
              </button>
            </div>

            <div className="grid grid-cols-4 gap-1.5">
              {dueCells.map((cell) => (
                <div
                  key={cell.month}
                  title={cell.note || undefined}
                  className={`py-1.5 px-1 text-center text-[11px] rounded-sm border ${
                    cell.state === 'paid'
                      ? 'bg-[#5C2D16] dark:bg-[#E0A16A] border-[#5C2D16] dark:border-[#E0A16A] text-[#FFFDF8] dark:text-[#1A110C]'
                      : cell.state === 'waived'
                        ? 'bg-[#EFE7DA] dark:bg-[#2F231C] border-[#C9B9A3] dark:border-[#49382E] text-[#5C2D16] dark:text-[#E8B685]'
                        : cell.state === 'overdue'
                          ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-300'
                          : 'bg-transparent border-dashed border-[#D3C3AE] dark:border-[#3E2F26] text-[#7B6251] dark:text-[#B8A393]'
                  }`}
                >
                  <p className="font-mono font-bold text-[10px]">{cell.monthShortLabel}</p>
                  <p className="text-[10px]">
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
              <p className="text-[11px] text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{duesEval.overdueMonths.length} bulan belum lunas hingga bulan berjalan.</span>
              </p>
            ) : (
              <p className="text-[11px] text-[#2D6A4F] dark:text-emerald-300">
                Tidak ada tunggakan hingga bulan berjalan.
              </p>
            )}
          </section>
        </div>
      </div>

      {/* 4. OPEN RULED DRAWERS — Charts, Season Calendar & Phenology */}
      <div className="space-y-3 border-t border-[#D8C9B5] dark:border-[#3A2B22] pt-4">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          <div className="border-b border-dashed border-[#D3C3AE] dark:border-[#3E2F26] pb-3">
            <button
              type="button"
              onClick={onToggleTonaseChart}
              aria-expanded={isTonaseChartOpen}
              className="w-full py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
            >
              <div>
                <h2 className="font-display text-base font-bold text-[#241812] dark:text-[#F5ECE2]">
                  Arsip Tonase Bulanan
                </h2>
                <p className="text-[11px] font-mono tabular-nums text-[#7B6251] dark:text-[#B8A393]">
                  {formatNumber(financials.totalCherryKg, 0)} kg Cherry → {formatNumber(financials.totalGreenBeanKg, 1)} kg GB
                </p>
              </div>
              {isTonaseChartOpen ? (
                <ChevronUp className="w-4 h-4 text-[#5C2D16] dark:text-[#E8B685]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#5C2D16] dark:text-[#E8B685]" />
              )}
            </button>
            {isTonaseChartOpen && (
              <div className="pt-3">
                <DualBarChart
                  data={financials.monthlySeries.map((m) => ({
                    label: m.label,
                    primary: m.cherryKg,
                    secondary: m.greenBeanKg,
                  }))}
                  primaryLabel="Cherry Segar (kg)"
                  secondaryLabel="Green Bean 12,5% (kg)"
                  primaryColor="#9B2226"
                  secondaryColor="#5C2D16"
                  unit="kg"
                />
              </div>
            )}
          </div>

          {!isMandorView && (
            <div className="border-b border-dashed border-[#D3C3AE] dark:border-[#3E2F26] pb-3">
              <button
                type="button"
                onClick={onToggleCashChart}
                aria-expanded={isCashChartOpen}
                className="w-full py-1.5 flex items-center justify-between gap-2 text-left cursor-pointer"
              >
                <div>
                  <h2 className="font-display text-base font-bold text-[#241812] dark:text-[#F5ECE2]">
                    Arsip Arus Kas Kebun
                  </h2>
                  <p className="text-[11px] font-mono tabular-nums text-[#7B6251] dark:text-[#B8A393]">
                    Masuk {formatIdr(financials.totalIncomeIdr)} · Keluar {formatIdr(financials.totalExpenseIdr)}
                  </p>
                </div>
                {isCashChartOpen ? (
                  <ChevronUp className="w-4 h-4 text-[#5C2D16] dark:text-[#E8B685]" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-[#5C2D16] dark:text-[#E8B685]" />
                )}
              </button>
              {isCashChartOpen && (
                <div className="pt-3">
                  <DualBarChart
                    data={financials.monthlySeries.map((m) => ({
                      label: m.label,
                      primary: m.incomeIdr,
                      secondary: m.expenseIdr,
                    }))}
                    primaryLabel="Pemasukan (Rp)"
                    secondaryLabel="Pengeluaran (Rp)"
                    primaryColor="#2D6A4F"
                    secondaryColor="#A0522D"
                    isCurrency
                  />
                </div>
              )}
            </div>
          )}
        </div>

        <SeasonCalendarCard
          block={block}
          fertilizations={fertilizations}
          fieldLogs={fieldLogs}
          weatherRegimeOverride={weather?.recommendedRegime}
          defaultOpen={false}
        />

        {detailMode === 'profesional' && (
          <section className="pt-4 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <p className="text-[11px] italic font-display text-[#8B5A3C] dark:text-[#D49A6A]">
                  Umur {ageYears} thn ({ageClassLabel}) · pH {formatNumber(block.soilPh ?? 5.6, 1)}
                </p>
                <h2 className="font-display text-base sm:text-lg font-bold text-[#241812] dark:text-[#F5ECE2]">
                  Siklus Fenologi Kopi
                </h2>
              </div>
              <button
                type="button"
                onClick={onToggleShowAllPhenology}
                className="text-xs font-semibold text-[#5C2D16] dark:text-[#E8B685] underline cursor-pointer"
              >
                {showAllPhenology ? 'Ringkas' : 'Lihat 4 Fase'}
              </button>
            </div>

            {!showAllPhenology ? (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-4 border-b border-[#D8C9B5] dark:border-[#3A2B22]">
                  {phenologyStages.map((stage, idx) => {
                    const isCurrent = stage.activeMonths.includes(currentMonth);
                    const isSelected = activePhenologyStage.id === stage.id;
                    return (
                      <button
                        key={stage.id}
                        type="button"
                        onClick={() => onSelectPhenology(stage.id)}
                        className={`pb-2 border-b-2 -mb-px text-left cursor-pointer transition-colors ${
                          isSelected
                            ? 'border-[#5C2D16] dark:border-[#E0A16A] text-[#241812] dark:text-[#F5ECE2]'
                            : 'border-transparent text-[#7B6251] dark:text-[#B8A393] hover:text-[#241812] dark:hover:text-[#F5ECE2]'
                        }`}
                      >
                        <p className="font-display font-bold text-xs">
                          0{idx + 1}. {stage.monthWindow}
                        </p>
                        <p className="text-[10px]">
                          {isCurrent ? 'Aktif Bulan Ini' : stage.phaseLabel.replace(/^\d+\.\s*/, '')}
                        </p>
                      </button>
                    );
                  })}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <p className="text-[#4A382B] dark:text-[#D9C7B6] leading-relaxed">
                    <strong className="font-display text-[#241812] dark:text-[#F5ECE2] block mb-0.5">
                      {activePhenologyStage.phaseLabel}
                    </strong>
                    {activePhenologyStage.physiologicalFocus}
                  </p>
                  <p className="text-[#4A382B] dark:text-[#D9C7B6] leading-relaxed">
                    <strong className="font-display text-[#241812] dark:text-[#F5ECE2] block mb-0.5">
                      Rekomendasi Lapangan
                    </strong>
                    {activePhenologyStage.recommendedAction}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
                {phenologyStages.map((stage) => (
                  <div
                    key={stage.id}
                    className="pt-2 border-t border-dotted border-[#C9B9A3] dark:border-[#3E2F26] space-y-1"
                  >
                    <p className="font-display font-bold text-[#5C2D16] dark:text-[#E8B685]">
                      {stage.phaseLabel}
                    </p>
                    <p className="text-[11px] font-mono text-[#7B6251] dark:text-[#B8A393]">
                      {stage.monthWindow}
                    </p>
                    <p className="text-[#4A382B] dark:text-[#D9C7B6] leading-snug">
                      {stage.recommendedAction}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
};
