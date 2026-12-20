import type {
  DailyDryingReading,
  PostHarvestLog,
  PostHarvestStatus,
  WeatherSummary,
} from '../types/coffee';

export const SNI_TARGET_MOISTURE_PCT = 12.5;

export const FERMENTATION_METHOD_LABELS: Record<string, string> = {
  basah_18_24j: 'Fermentasi Basah (18–24 jam)',
  kering_anaerob: 'Fermentasi Kering / Anaerob',
  honey_mucilage: 'Honey / Lendir Sebagian',
  tanpa_fermentasi: 'Natural / Tanpa Fermentasi',
};

export const POST_HARVEST_STATUS_LABELS: Record<PostHarvestStatus, string> = {
  fermenting: 'Fermentasi',
  drying: 'Penjemuran',
  stored: 'Disimpan Gudang',
  completed: 'Selesai',
};

export interface PostHarvestAnalysis {
  latestMoisturePercent: number;
  latestReadingDate: string | null;
  dryingDaysLogged: number;
  moistureDroppedPct: number;
  avgDryingRatePerDayPct: number;
  weatherAdjustedRatePerDayPct: number;
  estimatedDaysToSni125: number;
  estimatedFinishDateIso: string | null;
  sniMoistureOk: boolean;
  progressToSniPct: number;
  dryingShrinkPercent: number | null;
  storageShrinkPercent: number | null;
  weatherRiskLevel: 'optimal' | 'waspada' | 'risiko_tinggi';
  weatherRiskNote: string;
}

function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((p) => !Number.isFinite(p))) return isoDate;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

export function analyzePostHarvestBatch(
  log: PostHarvestLog,
  weather?: WeatherSummary | null
): PostHarvestAnalysis {
  const sortedReadings = [...(log.dailyDryingLogs || [])].sort((a, b) =>
    a.date.localeCompare(b.date)
  );
  const latest = sortedReadings[sortedReadings.length - 1];
  const latestMoisturePercent = latest ? latest.moisturePercent : log.initialMoisturePercent;
  const latestReadingDate = latest ? latest.date : log.startDate;
  const dryingDaysLogged = sortedReadings.length;

  const moistureDroppedPct = Number(
    Math.max(0, log.initialMoisturePercent - latestMoisturePercent).toFixed(1)
  );

  // Determine observed drying rate (%/day) if we have >= 2 readings or 1 reading after startDate
  let observedRate = 0;
  if (sortedReadings.length >= 2) {
    const first = sortedReadings[0];
    const last = sortedReadings[sortedReadings.length - 1];
    const spanMs = new Date(last.date).getTime() - new Date(first.date).getTime();
    const spanDays = Math.max(1, Math.round(spanMs / (1000 * 60 * 60 * 24)));
    const delta = first.moisturePercent - last.moisturePercent;
    if (delta > 0) {
      observedRate = delta / spanDays;
    }
  } else if (sortedReadings.length === 1 && moistureDroppedPct > 0) {
    const spanMs = new Date(latest.date).getTime() - new Date(log.startDate).getTime();
    const spanDays = Math.max(1, Math.round(spanMs / (1000 * 60 * 60 * 24)));
    observedRate = moistureDroppedPct / spanDays;
  }

  // Fallback baseline rate by process method when no drop observed yet
  const baselineRate =
    log.processMethod === 'natural'
      ? 2.2
      : log.processMethod === 'honey'
        ? 2.8
        : 3.3;

  const avgDryingRatePerDayPct = Number((observedRate > 0 ? observedRate : baselineRate).toFixed(2));

  // Weather adjustment using BMKG/Open-Meteo 5-day rain forecast
  let weatherFactor = 1.0;
  let weatherRiskLevel: PostHarvestAnalysis['weatherRiskLevel'] = 'optimal';
  let weatherRiskNote = 'Cuaca kondusif untuk penjemuran para-para.';

  if (weather && weather.days && weather.days.length > 0) {
    const totalRain = weather.total5DayRainMm;
    const avgHumidity =
      weather.days.reduce((sum, d) => sum + (d.humidityAvg ?? 75), 0) / weather.days.length;

    if (totalRain >= 60 || avgHumidity >= 86) {
      weatherFactor = 0.55;
      weatherRiskLevel = 'risiko_tinggi';
      weatherRiskNote = `Hujan tinggi (${totalRain.toFixed(0)} mm/5 hari) & RH rata-rata ${avgHumidity.toFixed(0)}%. Siapkan penutup UV, balik biji tiap 2 jam, dan hindari penjemuran tipis di lantai terbuka.`;
    } else if (totalRain >= 25 || avgHumidity >= 78) {
      weatherFactor = 0.78;
      weatherRiskLevel = 'waspada';
      weatherRiskNote = `Potensi hujan ringan–sedang (${totalRain.toFixed(0)} mm/5 hari). Percepat pengumpulan sebelum sore dan cek risiko jamur/re-humidifikasi.`;
    } else {
      weatherFactor = 1.1;
      weatherRiskLevel = 'optimal';
      weatherRiskNote = `Cerah/kering (${totalRain.toFixed(0)} mm/5 hari, RH ${avgHumidity.toFixed(0)}%). Target pengeringan merata hingga kadar air 12,5% SNI.`;
    }
  }

  const weatherAdjustedRatePerDayPct = Number(
    Math.max(0.6, avgDryingRatePerDayPct * weatherFactor).toFixed(2)
  );

  const sniMoistureOk = latestMoisturePercent <= SNI_TARGET_MOISTURE_PCT;
  const remainingMoisturePct = Math.max(0, latestMoisturePercent - SNI_TARGET_MOISTURE_PCT);
  const estimatedDaysToSni125 = sniMoistureOk
    ? 0
    : Math.max(1, Math.ceil(remainingMoisturePct / weatherAdjustedRatePerDayPct));

  const estimatedFinishDateIso = sniMoistureOk
    ? latestReadingDate
    : latestReadingDate
      ? addDaysIso(latestReadingDate, estimatedDaysToSni125)
      : null;

  const totalNeedDrop = Math.max(1, log.initialMoisturePercent - SNI_TARGET_MOISTURE_PCT);
  const progressToSniPct = sniMoistureOk
    ? 100
    : Math.max(0, Math.min(99, Math.round((moistureDroppedPct / totalNeedDrop) * 100)));

  const dryingShrinkPercent =
    typeof log.finalParchmentKg === 'number' && log.initialWetKg > 0
      ? Number((((log.initialWetKg - log.finalParchmentKg) / log.initialWetKg) * 100).toFixed(1))
      : null;

  const storageShrinkPercent =
    typeof log.storedGreenBeanKg === 'number' &&
    typeof log.afterStorageGreenBeanKg === 'number' &&
    log.storedGreenBeanKg > 0
      ? Number(
          (((log.storedGreenBeanKg - log.afterStorageGreenBeanKg) / log.storedGreenBeanKg) * 100).toFixed(2)
        )
      : null;

  return {
    latestMoisturePercent: Number(latestMoisturePercent.toFixed(1)),
    latestReadingDate,
    dryingDaysLogged,
    moistureDroppedPct,
    avgDryingRatePerDayPct,
    weatherAdjustedRatePerDayPct,
    estimatedDaysToSni125,
    estimatedFinishDateIso,
    sniMoistureOk,
    progressToSniPct,
    dryingShrinkPercent,
    storageShrinkPercent,
    weatherRiskLevel,
    weatherRiskNote,
  };
}

export function validatePostHarvestLogInput(input: {
  batchCode: string;
  startDate: string;
  initialWetKg: number;
  initialMoisturePercent: number;
  fermentationHours?: number;
  dailyDryingLogs?: DailyDryingReading[];
  storedGreenBeanKg?: number;
  afterStorageGreenBeanKg?: number;
  storageDays?: number;
}): { ok: true } | { ok: false; error: string } {
  if (!input.batchCode || input.batchCode.trim().length < 2) {
    return { ok: false, error: 'Kode batch pasca-panen wajib diisi minimal 2 karakter.' };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.startDate)) {
    return { ok: false, error: 'Tanggal mulai proses wajib berformat YYYY-MM-DD.' };
  }
  if (!Number.isFinite(input.initialWetKg) || input.initialWetKg <= 0 || input.initialWetKg > 1000000) {
    return { ok: false, error: 'Berat awal basah harus lebih dari 0 kg.' };
  }
  if (
    !Number.isFinite(input.initialMoisturePercent) ||
    input.initialMoisturePercent < 5 ||
    input.initialMoisturePercent > 90
  ) {
    return { ok: false, error: 'Kadar air awal harus di antara 5% hingga 90%.' };
  }
  if (
    input.fermentationHours !== undefined &&
    (!Number.isFinite(input.fermentationHours) || input.fermentationHours < 0 || input.fermentationHours > 720)
  ) {
    return { ok: false, error: 'Durasi fermentasi tidak valid (0–720 jam).' };
  }
  if (input.dailyDryingLogs && input.dailyDryingLogs.length > 60) {
    return { ok: false, error: 'Maksimal 60 pembacaan kadar air harian per batch.' };
  }
  if (
    input.storedGreenBeanKg !== undefined &&
    input.afterStorageGreenBeanKg !== undefined &&
    input.afterStorageGreenBeanKg > input.storedGreenBeanKg * 1.1
  ) {
    return { ok: false, error: 'Berat setelah simpan tampak jauh lebih besar dari berat awal simpan.' };
  }
  if (
    input.storageDays !== undefined &&
    (!Number.isFinite(input.storageDays) || input.storageDays < 0 || input.storageDays > 3650)
  ) {
    return { ok: false, error: 'Lama simpan gudang harus di antara 0–3650 hari.' };
  }
  return { ok: true };
}
