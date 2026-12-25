import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Coins,
  ExternalLink,
  FlaskConical,
  Layers,
  MapPin,
  Megaphone,
  Plus,
  RefreshCw,
  Stethoscope,
  Sun,
  ThermometerSun,
} from 'lucide-react';
import heroPlantationImg from '../assets/images/coffee_hero_plantation_1797351340493.jpg';
import roasteryHeroImg from '../assets/images/roastery_hero_bg_1797871350321.jpg';
import atlasHeroImg from '../assets/images/atlas_hero_bg_1797871352149.jpg';
import { AtlasBeranda } from '../components/AtlasBeranda';
import { LocationPickerModal, type LocationPickerTab } from '../components/LocationPickerModal';
import { RoasteryBeranda, type BerandaThemeSharedProps } from '../components/RoasteryBeranda';
import { SeasonCalendarCard } from '../components/SeasonCalendarCard';
import { DualBarChart } from '../components/SimpleCharts';
import { getCultivarById } from '../domain/coffeeCultivars';
import { COFFEE_PHENOLOGY_STAGES } from '../domain/coffeeDoctorEngine';
import {
  buildUpcomingReminders,
  evaluateMemberDues,
  filterAnnouncementsForGroup,
} from '../domain/coopAnalyticsEngine';
import { calculatePrecisionCoffeeDose } from '../domain/fertilizerEngine';
import {
  getAvailableFinancialYears,
  resolveDefaultPeriodYear,
  summarizeBlockFinancialsByYear,
} from '../domain/harvestCashbookEngine';
import { buildGoogleMapsExternalUrl } from '../domain/locationUtils';
import { normalizeBmkgAdm4 } from '../domain/weatherHybrid';
import { formatIdr, formatNumber, formatShortDate } from '../utils/formatters';
import { fetchWeatherHybridSafe } from '../utils/locationWeatherClient';
import type {
  CashbookEntry,
  CoffeeBlock,
  CoopAnnouncement,
  CoopDueRecord,
  CoopSettings,
  DetailMode,
  FertilizationLog,
  FieldLog,
  HarvestLog,
  MainTabId,
  WeatherSummary,
} from '../types/coffee';
import type { ThemeStyleId } from '../domain/themeEngine';

interface BerandaViewProps {
  block: CoffeeBlock;
  userUid: string;
  userFarmerGroup?: string;
  detailMode: DetailMode;
  coopSettings: CoopSettings;
  announcements: CoopAnnouncement[];
  dues: CoopDueRecord[];
  fertilizations: FertilizationLog[];
  harvests: HarvestLog[];
  cashbook: CashbookEntry[];
  fieldLogs: FieldLog[];
  onNavigateTab: (tab: MainTabId) => void;
  onQuickHarvest: () => void;
  onEditBlock: () => void;
  onUpdateBlock: (updated: CoffeeBlock) => Promise<void>;
  onOpenPocketGuide?: () => void;
  isMandorView?: boolean;
  isOnline?: boolean;
  themeStyle?: ThemeStyleId;
}

export const BerandaView: React.FC<BerandaViewProps> = ({
  block,
  userUid,
  userFarmerGroup,
  detailMode,
  coopSettings,
  announcements,
  dues,
  fertilizations,
  harvests,
  cashbook,
  fieldLogs,
  onNavigateTab,
  onQuickHarvest,
  onEditBlock,
  onUpdateBlock,
  onOpenPocketGuide,
  isMandorView = false,
  isOnline = true,
  themeStyle = 'emerald',
}) => {
  const readAnnStorageKey = `bpk_read_announcements_v1_${userUid || 'anon'}`;
  const [heroImgError, setHeroImgError] = useState(false);
  const [showAllAnn, setShowAllAnn] = useState(false);
  const [showOtherGroupAnn, setShowOtherGroupAnn] = useState(false);
  const [readAnnIds, setReadAnnIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(readAnnStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [showAllDuesMonths, setShowAllDuesMonths] = useState(false);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(readAnnStorageKey);
      const parsed = raw ? JSON.parse(raw) : [];
      setReadAnnIds(Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : []);
    } catch {
      setReadAnnIds([]);
    }
  }, [readAnnStorageKey]);

  const markAnnouncementsRead = (ids: string[]) => {
    if (ids.length === 0) return;
    setReadAnnIds((prev) => {
      const merged = Array.from(new Set([...prev, ...ids])).slice(-200);
      try {
        localStorage.setItem(readAnnStorageKey, JSON.stringify(merged));
      } catch {
        // ignore storage limit
      }
      return merged;
    });
  };
  const [weather, setWeather] = useState<WeatherSummary | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherSyncedAt, setWeatherSyncedAt] = useState<string | null>(null);
  const [showLocationPicker, setShowLocationPicker] = useState(false);
  const [pickerInitialTab, setPickerInitialTab] = useState<LocationPickerTab>('gps');
  const [pickerMapView, setPickerMapView] = useState<'osm' | 'google_sat'>('osm');
  const [isQuickActionsOpen, setIsQuickActionsOpen] = useState(false);
  const [isWeatherOpen, setIsWeatherOpen] = useState(false);
  const [isTonaseChartOpen, setIsTonaseChartOpen] = useState(false);
  const [isCashChartOpen, setIsCashChartOpen] = useState(false);

  const openLocationModal = (tab: LocationPickerTab, mapView: 'osm' | 'google_sat' = 'osm') => {
    setPickerInitialTab(tab);
    setPickerMapView(mapView);
    setShowLocationPicker(true);
  };

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  const defaultPhenologyId = useMemo(() => {
    const matched = COFFEE_PHENOLOGY_STAGES.find((st) => st.activeMonths.includes(currentMonth));
    return matched?.id || COFFEE_PHENOLOGY_STAGES[0].id;
  }, [currentMonth]);

  const [selectedPhenologyId, setSelectedPhenologyId] = useState<string>(defaultPhenologyId);
  const [showAllPhenology, setShowAllPhenology] = useState(false);

  const activePhenologyStage =
    COFFEE_PHENOLOGY_STAGES.find((st) => st.id === selectedPhenologyId) || COFFEE_PHENOLOGY_STAGES[0];

  const availableYears = useMemo(
    () => getAvailableFinancialYears(harvests, cashbook, fertilizations),
    [harvests, cashbook, fertilizations]
  );
  const defaultPeriodYear = useMemo(
    () => resolveDefaultPeriodYear(availableYears, currentYear),
    [availableYears, currentYear]
  );
  const [periodYear, setPeriodYear] = useState<number | 'all'>(defaultPeriodYear);

  useEffect(() => {
    setPeriodYear((prev) => {
      if (prev === 'all') return prev;
      if (availableYears.length === 0) return currentYear;
      return availableYears.includes(prev) ? prev : defaultPeriodYear;
    });
  }, [availableYears, currentYear, defaultPeriodYear]);

  const cultivar = getCultivarById(block.cultivarId);
  const precision = calculatePrecisionCoffeeDose(block, periodYear === 'all' ? currentYear : periodYear);
  const financials = useMemo(
    () => summarizeBlockFinancialsByYear(block.areaHa, harvests, cashbook, periodYear),
    [block.areaHa, harvests, cashbook, periodYear]
  );
  const duesEval = evaluateMemberDues(
    userUid,
    dues,
    currentYear,
    coopSettings.defaultMonthlyAmountIdr,
    currentYear,
    currentMonth
  );

  const realizedChemKg = useMemo(() => {
    const filteredFerts =
      periodYear === 'all'
        ? fertilizations
        : fertilizations.filter((f) => f.date?.startsWith(`${periodYear}-`));
    return filteredFerts.reduce((s, f) => s + f.totalKg, 0);
  }, [fertilizations, periodYear]);
  const fertilizerProgressPct =
    precision.grandTotalChemicalKg > 0
      ? Math.min(100, Math.round((realizedChemKg / precision.grandTotalChemicalKg) * 100))
      : 0;
  const periodLabel = periodYear === 'all' ? 'Semua Tahun' : `Tahun ${periodYear}`;

  const activeFieldLogs = fieldLogs
    .filter((l) => l.status !== 'resolved')
    .sort((a, b) => b.date.localeCompare(a.date));

  const upcomingReminders = useMemo(
    () =>
      buildUpcomingReminders({
        fieldLogs,
        duesEval,
        coopSettings,
        fertilizations,
        now,
      }),
    [fieldLogs, duesEval, coopSettings, fertilizations, currentYear, currentMonth]
  );

  const memberGroupLabel = (userFarmerGroup || block.farmerGroup || '').trim();
  const groupedAnnouncements = useMemo(
    () => filterAnnouncementsForGroup(announcements, memberGroupLabel),
    [announcements, memberGroupLabel]
  );
  const relevantAnnouncements = showOtherGroupAnn ? announcements : groupedAnnouncements.targeted;
  const readSet = useMemo(() => new Set(readAnnIds), [readAnnIds]);
  const unreadAnnCount = useMemo(
    () => groupedAnnouncements.targeted.filter((a) => !readSet.has(a.id)).length,
    [groupedAnnouncements.targeted, readSet]
  );
  const displayedAnnouncements = showAllAnn ? relevantAnnouncements : relevantAnnouncements.slice(0, 3);
  const weatherRegimeLabel =
    block.weatherRegime === 'hujan_lebat'
      ? 'Hujan Lebat (>120 mm)'
      : block.weatherRegime === 'kemarau'
        ? 'Kemarau / Kering'
        : 'Optimal / Lembap';

  const fetchWeather = useCallback(
    async (
      lat: number,
      lng: number,
      adm4Code?: string,
      forceRefresh = false,
      signal?: AbortSignal
    ) => {
      setWeatherLoading(true);
      setWeatherError(null);
      try {
        const data = await fetchWeatherHybridSafe({
          lat,
          lng,
          adm4Code,
          forceRefresh,
          signal,
        });
        setWeather(data);
        const nowTime = new Date();
        setWeatherSyncedAt(
          `${String(nowTime.getHours()).padStart(2, '0')}:${String(nowTime.getMinutes()).padStart(2, '0')}`
        );
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
        setWeatherError(err instanceof Error ? err.message : 'Cuaca offline');
      } finally {
        setWeatherLoading(false);
      }
    },
    []
  );

  const wasOnlineRef = useRef(isOnline);

  useEffect(() => {
    const controller = new AbortController();
    void fetchWeather(block.latitude, block.longitude, block.bmkgAdm4Code, false, controller.signal);
    return () => controller.abort();
  }, [block.latitude, block.longitude, block.bmkgAdm4Code, fetchWeather]);

  useEffect(() => {
    const cameBackOnline = !wasOnlineRef.current && isOnline;
    wasOnlineRef.current = isOnline;
    if (!cameBackOnline) return;
    const controller = new AbortController();
    void fetchWeather(block.latitude, block.longitude, block.bmkgAdm4Code, true, controller.signal);
    return () => controller.abort();
  }, [isOnline, block.latitude, block.longitude, block.bmkgAdm4Code, fetchWeather]);

  const handleApplyBlockCoordinates = async (
    lat: number,
    lng: number,
    adm4Code?: string,
    adm4Label?: string
  ) => {
    const cleanAdm4 = normalizeBmkgAdm4(adm4Code);
    const cleanLabel = cleanAdm4 && adm4Label ? adm4Label.trim().slice(0, 160) : undefined;
    let detectedRegime = block.weatherRegime;
    setWeatherError(null);
    try {
      const json = await fetchWeatherHybridSafe({
        lat,
        lng,
        adm4Code: cleanAdm4,
        forceRefresh: true,
      });
      setWeather(json);
      setWeatherError(null);
      detectedRegime = json.recommendedRegime;
      const t = new Date();
      setWeatherSyncedAt(`${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`);
    } catch (err) {
      setWeatherError(err instanceof Error ? err.message : 'Prakiraan cuaca sementara tidak merespons');
    }
    await onUpdateBlock({
      ...block,
      latitude: lat,
      longitude: lng,
      bmkgAdm4Code: cleanAdm4,
      bmkgAdm4Label: cleanLabel,
      weatherRegime: detectedRegime,
    });
  };

  const isRoastery = themeStyle === 'roastery';
  const isAtlas = themeStyle === 'atlas';
  const heroMedia = isRoastery
    ? {
        src: roasteryHeroImg,
        alt: 'Kebun kopi nusantara saat senja keemasan dengan pondok penjemuran kayu',
        baseBg: 'bg-[#2C160C]',
        overlay: 'from-[#1F0F08]/92 via-[#3E1F10]/78 to-[#5C2D16]/45',
        kickerColor: 'text-amber-200',
        metaColor: 'text-amber-100/90',
      }
    : isAtlas
      ? {
          src: atlasHeroImg,
          alt: 'Foto udara hamparan kontur kebun kopi dataran tinggi berkabut biru',
          baseBg: 'bg-[#081A24]',
          overlay: 'from-[#06151E]/92 via-[#0C3547]/78 to-[#0C4A5E]/45',
          kickerColor: 'text-sky-200',
          metaColor: 'text-sky-100/90',
        }
      : {
          src: heroPlantationImg,
          alt: 'Hamparan kebun kopi arabika di bawah naungan pohon lamtoro',
          baseBg: 'bg-[#1B4332]',
          overlay: 'from-[#0F291E]/95 via-[#1B4332]/85 to-[#1B4332]/65',
          kickerColor: 'text-emerald-200',
          metaColor: 'text-emerald-100/90',
        };

  const heroSection = (
      <section
        className={`relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 ${heroMedia.baseBg} text-white ${
          isRoastery ? 'h-full flex flex-col justify-end' : ''
        }`}
      >
        {!heroImgError && (
          <img
            src={heroMedia.src}
            alt={heroMedia.alt}
            referrerPolicy="no-referrer"
            onError={() => setHeroImgError(true)}
            className="absolute inset-0 w-full h-full object-cover opacity-70"
          />
        )}
        <div
          className={`relative z-10 bg-gradient-to-r ${heroMedia.overlay} ${
            isRoastery
              ? 'h-full p-4 sm:p-6 flex flex-col justify-between gap-4'
              : isAtlas
                ? 'p-3 sm:p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3'
                : 'p-4 sm:p-5 flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4'
          }`}
        >
          <div className="space-y-1.5 max-w-2xl">
            <p className={`text-xs font-medium ${heroMedia.kickerColor}`}>
              {block.villageName || 'Kebun Kopi Binaan'} · {block.farmerGroup || coopSettings.coopName}
            </p>
            <h1 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white [text-wrap:balance]">
              {block.blockName}
            </h1>
            <p className={`text-xs ${heroMedia.metaColor} font-mono tabular-nums`}>
              {cultivar.name} · {formatNumber(block.areaHa, 2)} ha · {formatNumber(block.treeCount, 0)} pokok ·{' '}
              {block.elevationMdpl} mdpl · Naungan {block.shadePercent ?? 30}%
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onQuickHarvest}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-white text-[#1B4332] text-xs sm:text-sm font-bold hover:bg-emerald-50 transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Catat Panen Cepat (&lt;30 Detik)
            </button>
            {onOpenPocketGuide && (
              <button
                type="button"
                onClick={onOpenPocketGuide}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-white/40 text-white text-xs sm:text-sm font-semibold hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                Panduan Saku Offline
              </button>
            )}
            {!isMandorView && (
              <button
                type="button"
                onClick={onEditBlock}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-white/40 text-white text-xs sm:text-sm font-semibold hover:bg-white/10 transition-colors whitespace-nowrap"
              >
                Profil Blok
              </button>
            )}
          </div>
        </div>
      </section>
  );

  const kpiSection = (
      <section
        aria-label="Ringkasan Kinerja Blok"
        className={`space-y-2 ${isRoastery ? 'h-full flex flex-col justify-between' : ''}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs sm:text-sm font-bold text-slate-700 dark:text-slate-200">
            Ringkasan Kinerja Blok · {periodLabel}
          </h2>
          <div className="flex items-center gap-2">
            <label htmlFor="beranda-period-year" className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Periode:
            </label>
            <select
              id="beranda-period-year"
              value={String(periodYear)}
              onChange={(e) => {
                const v = e.target.value;
                setPeriodYear(v === 'all' ? 'all' : Number(v));
              }}
              className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono font-semibold text-slate-900 dark:text-white"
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

        <div
          className={`grid gap-2.5 ${
            isRoastery ? 'grid-cols-2 flex-1' : 'grid-cols-2 lg:grid-cols-4 sm:gap-3.5'
          }`}
        >
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-3.5 space-y-0.5">
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">Green Bean (12,5% KA)</p>
            <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {formatNumber(financials.totalGreenBeanKg, 1)} kg
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Cherry: {formatNumber(financials.totalCherryKg, 0)} kg · Petik Merah {financials.avgRedCherryPercent}%
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-3.5 space-y-0.5">
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">Produktivitas Lahan</p>
            <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-[#1B4332] dark:text-emerald-300">
              {formatNumber(financials.yieldGreenBeanKgPerHa, 0)} kg/ha
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Potensi kultivar: {formatNumber(cultivar.potentialGreenBeanTonHa * 1000, 0)} kg/ha
            </p>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-3.5 space-y-0.5">
            {isMandorView ? (
              <>
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">Status Akses Blok</p>
                <p className="text-base sm:text-lg font-extrabold text-[#1B4332] dark:text-emerald-300">
                  Mode Mandor
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Data keuangan pemilik disembunyikan
                </p>
              </>
            ) : (
              <>
                <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">Keuntungan Bersih</p>
                <p
                  className={`text-base sm:text-xl font-extrabold font-mono tabular-nums ${
                    financials.netProfitIdr >= 0
                      ? 'text-emerald-700 dark:text-emerald-300'
                      : 'text-red-600 dark:text-red-400'
                  }`}
                >
                  {formatIdr(financials.netProfitIdr)}
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  HPP: {formatIdr(financials.hppPerKgGreenBean)} / kg GB
                </p>
              </>
            )}
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 sm:p-3.5 space-y-0.5">
            <p className="text-[11px] sm:text-xs text-slate-500 dark:text-slate-400">Realisasi Pemupukan</p>
            <p className="text-base sm:text-xl font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
              {fertilizerProgressPct}%
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              {formatNumber(realizedChemKg, 0)} / {formatNumber(precision.grandTotalChemicalKg, 0)} kg{' '}
              {periodYear === 'all' ? 'total vs target/thn' : 'target/thn'}
            </p>
          </div>
        </div>
      </section>
  );

  const quickActionsSection = (
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setIsQuickActionsOpen((o) => !o)}
            aria-expanded={isQuickActionsOpen}
            className="flex-1 min-w-0 flex items-center justify-between gap-2 text-left group"
          >
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Aksi Cepat Lapangan &amp; Agenda Minggu Ini
              </h2>
              {!isQuickActionsOpen && (
                <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                  3 pintasan cepat lapangan · {activeFieldLogs.length} kasus dipantau
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {isQuickActionsOpen && (
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  {activeFieldLogs.length} kasus dipantau
                </span>
              )}
              <span className="min-h-[30px] min-w-[30px] rounded-lg border border-slate-200 dark:border-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 group-hover:bg-slate-50 dark:group-hover:bg-slate-800">
                {isQuickActionsOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </span>
            </div>
          </button>
        </div>

        {isQuickActionsOpen && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 pt-1 items-start">
            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <button
                type="button"
                onClick={onQuickHarvest}
                className="min-h-[56px] p-2.5 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-[#1B4332] dark:hover:border-emerald-500 text-left flex items-center gap-2.5 transition-colors"
              >
                <span className="w-9 h-9 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 text-[#1B4332] dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Coins className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                    Catat Panen Cherry
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Konversi otomatis ke Green Bean 12,5% KA
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('kebun')}
                className="min-h-[56px] p-2.5 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-[#1B4332] dark:hover:border-emerald-500 text-left flex items-center gap-2.5 transition-colors"
              >
                <span className="w-9 h-9 rounded-lg bg-amber-50 dark:bg-amber-950/40 text-[#B58328] flex items-center justify-center shrink-0">
                  <FlaskConical className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                    Catat Pemupukan Blok
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Penjaga jeda 14–21 hari Dolomit vs Urea/SP-36
                  </p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => onNavigateTab('dokter')}
                className="min-h-[56px] p-2.5 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-800 hover:border-[#1B4332] dark:hover:border-emerald-500 text-left flex items-center gap-2.5 transition-colors"
              >
                <span className="w-9 h-9 rounded-lg bg-rose-50 dark:bg-rose-950/40 text-[#9B2226] dark:text-rose-400 flex items-center justify-center shrink-0">
                  <Stethoscope className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                    Buka Dokter Kopi
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                    Skrining hara, PBKo/Karat Daun &amp; Peta Hotspot
                  </p>
                </div>
              </button>
            </div>

            <div className="lg:col-span-5 border-t lg:border-t-0 lg:border-l border-slate-200 dark:border-slate-800 pt-2.5 lg:pt-0 lg:pl-4 space-y-1.5">
              <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
                Agenda &amp; Pengingat Mendatang ({upcomingReminders.length})
              </h3>
              {upcomingReminders.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Tidak ada pengingat mendesak. Cek ulang OPT, iuran kas, dan jeda pemupukan aman.
                </p>
              ) : (
                <ul className="space-y-1.5">
                  {upcomingReminders.slice(0, 4).map((rem) => (
                    <li
                      key={rem.id}
                      className="flex items-center justify-between gap-3 text-xs py-1 border-b last:border-b-0 border-slate-100 dark:border-slate-800"
                    >
                      <button
                        type="button"
                        onClick={() => onNavigateTab(rem.targetTab)}
                        className="min-w-0 text-left hover:underline"
                      >
                        <span className="font-semibold text-slate-900 dark:text-slate-100">{rem.title}</span>
                        <span className="block text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {rem.subtitle}
                        </span>
                      </button>
                      <span
                        className={`font-mono tabular-nums text-[11px] font-semibold shrink-0 ${
                          rem.urgency === 'overdue'
                            ? 'text-red-600 dark:text-rose-400'
                            : rem.urgency === 'soon'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-slate-600 dark:text-slate-400'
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
            </div>
          </div>
        )}
      </section>
  );

  const weatherSection = (
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setIsWeatherOpen((o) => !o)}
            aria-expanded={isWeatherOpen}
            className="flex-1 min-w-[200px] text-left group"
          >
            <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              {block.weatherRegime === 'hujan_lebat' ? (
                <CloudRain className="w-4 h-4 text-sky-600 shrink-0" aria-hidden="true" />
              ) : block.weatherRegime === 'kemarau' ? (
                <ThermometerSun className="w-4 h-4 text-amber-600 shrink-0" aria-hidden="true" />
              ) : (
                <Sun className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
              )}
              <span>Weather Gatekeeper (5 Hari)</span>
            </h2>
            <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {Number(block.latitude || 0).toFixed(4)}, {Number(block.longitude || 0).toFixed(4)}
              {weather ? ` · Hujan 5h: ${weather.total5DayRainMm} mm` : ''}
              {weatherSyncedAt ? ` · ${weatherSyncedAt}` : ''}
              {!isWeatherOpen ? ` · Regime: ${weatherRegimeLabel}` : ''}
            </p>
          </button>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => openLocationModal('gps')}
              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1 whitespace-nowrap"
            >
              <MapPin className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
              Lokasi Lahan
            </button>
            <button
              type="button"
              onClick={() => void fetchWeather(block.latitude, block.longitude, block.bmkgAdm4Code, true)}
              disabled={weatherLoading}
              aria-label="Segarkan prakiraan cuaca real-time"
              className="min-h-[34px] px-2.5 py-1 rounded-lg bg-[#1B4332] text-white text-[11px] font-semibold hover:bg-[#143326] disabled:opacity-60 flex items-center gap-1 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${weatherLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              Segarkan
            </button>
            <button
              type="button"
              onClick={() => setIsWeatherOpen((o) => !o)}
              aria-expanded={isWeatherOpen}
              aria-label={isWeatherOpen ? 'Tutup detail Weather Gatekeeper' : 'Buka detail Weather Gatekeeper'}
              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center gap-1 text-[11px] font-semibold text-[#1B4332] dark:text-emerald-300 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              <span className="hidden sm:inline">{isWeatherOpen ? 'Tutup' : 'Detail 5 Hari'}</span>
              {isWeatherOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {!isWeatherOpen && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-600 dark:text-slate-300 pt-1.5 border-t border-slate-100 dark:border-slate-800">
            <span className="truncate">
              Regime: <strong>{weatherRegimeLabel}</strong>
              {block.bmkgAdm4Label || weather?.adm4Label
                ? ` · ${block.bmkgAdm4Label || weather?.adm4Label}`
                : ' · Prakiraan Koordinat Open-Meteo'}
            </span>
            <button
              type="button"
              onClick={() => setIsWeatherOpen(true)}
              className="text-[#1B4332] dark:text-emerald-300 font-semibold hover:underline shrink-0"
            >
              Lihat 5 Hari &amp; Desa BMKG
            </button>
          </div>
        )}

        {isWeatherOpen && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-center pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="lg:col-span-5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <span>Regime blok: <strong className="text-slate-700 dark:text-slate-200">{weatherRegimeLabel}</strong></span>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => openLocationModal('map', 'google_sat')}
                    className="text-[#1B4332] dark:text-emerald-300 font-semibold hover:underline flex items-center gap-1 whitespace-nowrap"
                  >
                    <Layers className="w-3 h-3" aria-hidden="true" />
                    Satelit Maps
                  </button>
                  <a
                    href={buildGoogleMapsExternalUrl(block.latitude, block.longitude)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-slate-600 dark:text-slate-300 font-medium hover:underline flex items-center gap-1 whitespace-nowrap"
                  >
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                    Buka Maps
                  </a>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] py-1.5 border-y border-slate-100 dark:border-slate-800">
                <span className="text-slate-600 dark:text-slate-300 truncate">
                  Desa BMKG:{' '}
                  <strong className="text-slate-800 dark:text-slate-100">
                    {block.bmkgAdm4Code
                      ? `${block.bmkgAdm4Label || weather?.adm4Label || block.bmkgAdm4Code}`
                      : 'Belum dipilih (Open-Meteo)'}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={() => openLocationModal('bmkg')}
                  className="text-[#1B4332] dark:text-emerald-300 font-semibold hover:underline shrink-0"
                >
                  {block.bmkgAdm4Code ? 'Ubah Desa adm4' : 'Pilih Desa BMKG'}
                </button>
              </div>

              {weatherLoading && !weather && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Menyelaraskan prakiraan cuaca BMKG &amp; Open-Meteo...
                </p>
              )}
              {weatherError && (
                <p className="text-xs text-amber-700 dark:text-amber-300">
                  Menggunakan mode manual kebun ({weatherRegimeLabel}). Catatan: {weatherError}
                </p>
              )}
              {weather && (
                <div className="space-y-1">
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Sumber:{' '}
                    <strong className="text-slate-700 dark:text-slate-200">
                      {weather.sourceMode === 'bmkg_hybrid'
                        ? 'Hibrida BMKG (Hari 1–3) + Open-Meteo (Hari 4–5)'
                        : weather.sourceMode === 'bmkg_only'
                          ? 'BMKG Data Terbuka Resmi'
                          : 'Open-Meteo (Koordinat Lahan)'}
                    </strong>
                    {weather.bmkgNote ? ` · ${weather.bmkgNote}` : ''}
                  </p>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                    Total curah hujan 5 hari: <strong className="font-mono tabular-nums">{weather.total5DayRainMm} mm</strong>.{' '}
                    {weather.advisory}
                  </p>
                </div>
              )}
            </div>

            {weather && (
              <div className="lg:col-span-7 grid grid-cols-5 gap-1.5 sm:gap-2">
                {weather.days.map((d) => (
                  <div
                    key={d.date}
                    title={d.weatherDesc || undefined}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-1.5 py-2 sm:p-2.5 text-center space-y-0.5"
                  >
                    <p className="text-[10px] sm:text-[11px] font-mono text-slate-500 dark:text-slate-400 whitespace-nowrap">{d.date.slice(5)}</p>
                    <p className="text-[11px] sm:text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                      {d.precipitationMm} mm
                    </p>
                    <p className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      {Math.round(d.tempMin)}–{Math.round(d.tempMax)}°
                    </p>
                    <p
                      className={`text-[9px] font-bold tracking-tight uppercase ${
                        d.source === 'bmkg'
                          ? 'text-[#1B4332] dark:text-emerald-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {d.source === 'bmkg' ? 'BMKG' : 'OM'}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
  );

  const calendarSection = (
      <SeasonCalendarCard
        block={block}
        fertilizations={fertilizations}
        fieldLogs={fieldLogs}
        weatherRegimeOverride={weather?.recommendedRegime}
        defaultOpen={false}
      />
  );

  const announcementsSection = (
        <section
          aria-label="Papan Pengumuman dan Jadwal Kelompok Tani"
          className="h-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-start sm:items-center justify-between gap-2.5">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Megaphone className="w-4 h-4 shrink-0 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
                <span>Papan Pengumuman &amp; Jadwal Kelompok Tani</span>
                {unreadAnnCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-md bg-red-600 text-white text-[10px] font-bold">
                    {unreadAnnCount} Baru
                  </span>
                )}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Informasi resmi {coopSettings.coopName}
                {memberGroupLabel && !showOtherGroupAnn ? ` · Sasaran: Semua & ${memberGroupLabel}` : ''}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              {unreadAnnCount > 0 && (
                <button
                  type="button"
                  onClick={() => markAnnouncementsRead(groupedAnnouncements.targeted.map((a) => a.id))}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 whitespace-nowrap"
                >
                  Tandai Semua Dibaca
                </button>
              )}
              {groupedAnnouncements.hiddenCount > 0 && (
                <button
                  type="button"
                  onClick={() => setShowOtherGroupAnn((v) => !v)}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {showOtherGroupAnn ? 'Khusus Poktan Saya' : `Tampilkan Poktan Lain (+${groupedAnnouncements.hiddenCount})`}
                </button>
              )}
              {relevantAnnouncements.length > 3 && (
                <button
                  type="button"
                  onClick={() => setShowAllAnn((v) => !v)}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  {showAllAnn ? 'Ringkas' : `Lihat Semua (${relevantAnnouncements.length})`}
                </button>
              )}
            </div>
          </div>

          {displayedAnnouncements.length === 0 ? (
            <div className="flex-1 flex items-center justify-center rounded-xl bg-slate-50 dark:bg-slate-800/40 px-4 py-5 text-center">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Belum ada pengumuman untuk kelompok tani Anda dari pengurus {coopSettings.coopName}.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {displayedAnnouncements.map((ann) => {
                const isUnread = !readSet.has(ann.id);
                return (
                  <article key={ann.id} className="py-2 first:pt-0 last:pb-0 space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`font-bold ${
                            ann.category === 'penting'
                              ? 'text-red-600 dark:text-rose-400'
                              : ann.category === 'jadwal'
                                ? 'text-[#B58328]'
                                : 'text-[#1B4332] dark:text-emerald-400'
                          }`}
                        >
                          {ann.category === 'penting'
                            ? 'Penting'
                            : ann.category === 'jadwal'
                              ? 'Jadwal'
                              : ann.category === 'info'
                                ? 'Info'
                                : ann.category}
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
                            <span className="font-mono">{formatShortDate(ann.eventDate)}</span>
                          </>
                        )}
                      </div>
                      {isUnread ? (
                        <button
                          type="button"
                          onClick={() => markAnnouncementsRead([ann.id])}
                          className="text-[10px] font-bold text-[#1B4332] dark:text-emerald-300 hover:underline"
                        >
                          Tandai dibaca
                        </button>
                      ) : (
                        <span className="text-[10px] text-slate-400">Dibaca</span>
                      )}
                    </div>
                    <h3 className={`text-sm ${isUnread ? 'font-extrabold' : 'font-semibold'} text-slate-900 dark:text-slate-100`}>
                      {ann.title}
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{ann.body}</p>
                    {ann.location && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">Lokasi: {ann.location}</p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
  );

  const duesSection = (
        <section
          aria-label="Status Iuran Kas Bulanan Saya"
          className="h-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-3"
        >
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Status Iuran Kas Bulanan Saya ({currentYear})
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  Nominal standar {formatIdr(coopSettings.defaultMonthlyAmountIdr)}/bln · Jatuh tempo tgl{' '}
                  {coopSettings.dueDayOfMonth}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAllDuesMonths((v) => !v)}
                className="min-h-[32px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 shrink-0"
              >
                {showAllDuesMonths ? 'Ringkas' : 'Lihat 12 Bulan'}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Bulan Lunas / Bebas</p>
                <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-slate-900 dark:text-white">
                  {duesEval.paidMonthsCount} / 12
                  {duesEval.waivedMonthsCount > 0 && (
                    <span className="ml-1 text-xs font-semibold text-sky-700 dark:text-sky-300">
                      (+{duesEval.waivedMonthsCount} bebas)
                    </span>
                  )}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Total Dibayar</p>
                <p className="text-base sm:text-lg font-extrabold font-mono tabular-nums text-[#1B4332] dark:text-emerald-300">
                  {formatIdr(duesEval.totalPaidYearIdr)}
                </p>
              </div>
            </div>

            {showAllDuesMonths ? (
              <div className="grid grid-cols-4 gap-1.5 pt-0.5">
                {duesEval.cells.map((cell) => (
                  <div
                    key={cell.month}
                    title={cell.note || undefined}
                    className={`p-1.5 rounded-lg border text-center text-[11px] ${
                      cell.state === 'paid'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : cell.state === 'waived'
                          ? 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                          : cell.state === 'overdue'
                            ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                            : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                    }`}
                  >
                    <p className="font-bold">{cell.monthShortLabel}</p>
                    <p>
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
            ) : (
              <div className="grid grid-cols-4 gap-1.5">
                {duesEval.cells.slice(-4).map((cell) => (
                  <div
                    key={cell.month}
                    title={cell.note || undefined}
                    className={`p-1.5 rounded-lg border text-center text-[11px] ${
                      cell.state === 'paid'
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : cell.state === 'waived'
                          ? 'border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300'
                          : cell.state === 'overdue'
                            ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                            : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400'
                    }`}
                  >
                    <p className="font-bold">{cell.monthShortLabel}</p>
                    <p>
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
            )}
          </div>

          {duesEval.isArrears ? (
            <p className="text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>
                {duesEval.overdueMonths.length} bulan belum tercatat lunas hingga bulan berjalan.
              </span>
            </p>
          ) : (
            <p className="text-xs text-emerald-700 dark:text-emerald-300 pt-1 border-t border-slate-100 dark:border-slate-800">
              Tidak ada tunggakan hingga bulan berjalan.
            </p>
          )}
        </section>
  );

  const chartsSection = (
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <button
            type="button"
            onClick={() => setIsTonaseChartOpen((o) => !o)}
            aria-expanded={isTonaseChartOpen}
            className="w-full p-4 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
          >
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                Grafik Tonase Bulanan (Cherry vs Green Bean 12,5% KA)
              </h2>
              <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                {formatNumber(financials.totalCherryKg, 0)} kg Cherry →{' '}
                <strong>{formatNumber(financials.totalGreenBeanKg, 1)} kg GB</strong>
              </p>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B4332] dark:text-emerald-300 shrink-0">
              {isTonaseChartOpen ? 'Tutup' : 'Buka'}
              {isTonaseChartOpen ? (
                <ChevronUp className="w-4 h-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-4 h-4" aria-hidden="true" />
              )}
            </span>
          </button>
          {isTonaseChartOpen && (
            <div className="px-4 pb-4 pt-1 border-t border-slate-100 dark:border-slate-800">
              <DualBarChart
                data={financials.monthlySeries.map((m) => ({
                  label: m.label,
                  primary: m.cherryKg,
                  secondary: m.greenBeanKg,
                }))}
                primaryLabel="Cherry Segar (kg)"
                secondaryLabel="Green Bean 12,5% (kg)"
                primaryColor="#9B2226"
                secondaryColor="#1B4332"
                unit="kg"
              />
            </div>
          )}
        </div>

        {!isMandorView && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <button
              type="button"
              onClick={() => setIsCashChartOpen((o) => !o)}
              aria-expanded={isCashChartOpen}
              className="w-full p-4 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors"
            >
              <div className="min-w-0">
                <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white">
                  Pendapatan vs Pengeluaran Kebun
                </h2>
                <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                  Masuk {formatIdr(financials.totalIncomeIdr)} · Keluar {formatIdr(financials.totalExpenseIdr)}
                </p>
              </div>
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B4332] dark:text-emerald-300 shrink-0">
                {isCashChartOpen ? 'Tutup' : 'Buka'}
                {isCashChartOpen ? (
                  <ChevronUp className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <ChevronDown className="w-4 h-4" aria-hidden="true" />
                )}
              </span>
            </button>
            {isCashChartOpen && (
              <div className="px-4 pb-4 pt-1 border-t border-slate-100 dark:border-slate-800">
                <DualBarChart
                  data={financials.monthlySeries.map((m) => ({
                    label: m.label,
                    primary: m.incomeIdr,
                    secondary: m.expenseIdr,
                  }))}
                  primaryLabel="Pemasukan (Rp)"
                  secondaryLabel="Pengeluaran (Rp)"
                  primaryColor="#1B4332"
                  secondaryColor="#B58328"
                  isCurrency
                />
              </div>
            )}
          </div>
        )}
      </section>
  );

  const phenologySection =
      detailMode === 'profesional' ? (
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Ringkasan Agronomi Profesional &amp; Fenologi Kopi
              </h2>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {block.blockName} · Umur {precision.ageYears} thn ({precision.ageClass.label.split(' (')[0]}) · pH{' '}
                {formatNumber(block.soilPh ?? 5.6, 1)}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAllPhenology((v) => !v)}
              className="min-h-[34px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
            >
              {showAllPhenology ? 'Tampilan Ringkas' : 'Lihat Semua 4 Fase'}
            </button>
          </div>

          {!showAllPhenology ? (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                {COFFEE_PHENOLOGY_STAGES.map((stage, idx) => {
                  const isCurrent = stage.activeMonths.includes(currentMonth);
                  const isSelected = activePhenologyStage.id === stage.id;
                  return (
                    <button
                      key={stage.id}
                      type="button"
                      onClick={() => setSelectedPhenologyId(stage.id)}
                      className={`px-2.5 py-2 rounded-xl border text-left transition-colors ${
                        isSelected
                          ? 'bg-[#1B4332] text-white border-[#1B4332]'
                          : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-[#1B4332]'
                      }`}
                    >
                      <p className="text-[11px] font-bold truncate">
                        Fase {idx + 1} · {stage.monthWindow}
                      </p>
                      <p
                        className={`text-[10px] truncate ${
                          isSelected ? 'text-emerald-200' : isCurrent ? 'text-[#1B4332] dark:text-emerald-400 font-semibold' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {isCurrent ? 'Aktif Bulan Ini' : stage.phaseLabel.replace(/^\d+\.\s*/, '')}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="font-bold text-[#1B4332] dark:text-emerald-300">
                    {activePhenologyStage.phaseLabel} ({activePhenologyStage.monthWindow})
                  </p>
                  <p className="text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">
                    {activePhenologyStage.physiologicalFocus}
                  </p>
                </div>
                <div className="md:border-l md:border-slate-200 md:dark:border-slate-800 md:pl-3">
                  <p className="font-bold text-slate-900 dark:text-white">Tindakan Lapangan Disarankan:</p>
                  <p className="text-slate-700 dark:text-slate-200 mt-1 leading-relaxed">
                    {activePhenologyStage.recommendedAction}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {COFFEE_PHENOLOGY_STAGES.map((stage) => (
                <div
                  key={stage.id}
                  className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 space-y-1"
                >
                  <p className="text-xs font-bold text-[#1B4332] dark:text-emerald-300">{stage.phaseLabel}</p>
                  <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{stage.monthWindow}</p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">{stage.physiologicalFocus}</p>
                  <p className="text-xs text-slate-800 dark:text-slate-100 font-medium pt-0.5">{stage.recommendedAction}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      ) : null;

  const sharedThemeProps: BerandaThemeSharedProps = {
    block,
    heroSrc: heroMedia.src,
    heroAlt: heroMedia.alt,
    heroImgError,
    onHeroImgError: () => setHeroImgError(true),
    cultivarName: cultivar.name,
    cultivarPotentialKgHa: cultivar.potentialGreenBeanTonHa * 1000,
    coopSettings,
    detailMode,
    isMandorView,
    currentYear,
    currentMonth,
    availableYears,
    periodYear,
    onPeriodYearChange: setPeriodYear,
    periodLabel,
    financials,
    realizedChemKg,
    grandTotalChemKg: precision.grandTotalChemicalKg,
    fertilizerProgressPct,
    activeFieldLogsCount: activeFieldLogs.length,
    upcomingReminders,
    weather,
    weatherLoading,
    weatherError,
    weatherSyncedAt,
    weatherRegimeLabel,
    onRefreshWeather: () =>
      void fetchWeather(block.latitude, block.longitude, block.bmkgAdm4Code, true),
    onOpenLocation: openLocationModal,
    fertilizations,
    fieldLogs,
    announcements,
    displayedAnnouncements,
    targetedAnnouncementsIds: groupedAnnouncements.targeted.map((a) => a.id),
    unreadAnnCount,
    readSet,
    showAllAnn,
    onToggleShowAllAnn: () => setShowAllAnn((v) => !v),
    showOtherGroupAnn,
    onToggleOtherGroupAnn: () => setShowOtherGroupAnn((v) => !v),
    hiddenGroupAnnCount: groupedAnnouncements.hiddenCount,
    memberGroupLabel,
    onMarkAnnRead: markAnnouncementsRead,
    duesEval,
    showAllDuesMonths,
    onToggleAllDuesMonths: () => setShowAllDuesMonths((v) => !v),
    phenologyStages: COFFEE_PHENOLOGY_STAGES,
    activePhenologyStage,
    onSelectPhenology: setSelectedPhenologyId,
    showAllPhenology,
    onToggleShowAllPhenology: () => setShowAllPhenology((v) => !v),
    ageYears: precision.ageYears,
    ageClassLabel: precision.ageClass.label.split(' (')[0],
    onNavigateTab,
    onQuickHarvest,
    onEditBlock,
    onOpenPocketGuide,
    isTonaseChartOpen,
    onToggleTonaseChart: () => setIsTonaseChartOpen((o) => !o),
    isCashChartOpen,
    onToggleCashChart: () => setIsCashChartOpen((o) => !o),
  };

  return (
    <div className={isAtlas ? 'space-y-3' : 'space-y-4'}>
      {isRoastery ? (
        <RoasteryBeranda {...sharedThemeProps} />
      ) : isAtlas ? (
        <AtlasBeranda {...sharedThemeProps} />
      ) : (
        <>
          {/* Kebun Nusantara (Default): Classic Balanced Botanical Flow */}
          {heroSection}
          {kpiSection}
          {quickActionsSection}
          {weatherSection}
          {calendarSection}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
            <div className="lg:col-span-7">{announcementsSection}</div>
            <div className="lg:col-span-5">{duesSection}</div>
          </div>
          {chartsSection}
          {phenologySection}
        </>
      )}

      {showLocationPicker && (
        <LocationPickerModal
          initialLat={block.latitude}
          initialLng={block.longitude}
          initialAdm4Code={block.bmkgAdm4Code}
          initialAdm4Label={block.bmkgAdm4Label}
          initialTab={pickerInitialTab}
          initialMapView={pickerMapView}
          blockName={block.blockName}
          onClose={() => setShowLocationPicker(false)}
          onApplyCoordinates={handleApplyBlockCoordinates}
        />
      )}
    </div>
  );
};
