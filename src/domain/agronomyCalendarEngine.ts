import type {
  CoffeeBlock,
  FertilizationLog,
  FieldLog,
  WeatherRegime,
} from '../types/coffee';
import { calculatePrecisionCoffeeDose } from './fertilizerEngine';

export type AgronomyEventKind =
  | 'fertilizer'
  | 'conflict_wait'
  | 'opt_recheck'
  | 'phenology'
  | 'weather_alert';

export interface AgronomyCalendarEvent {
  id: string;
  date: string; // YYYY-MM-DD
  month: number; // 1..12
  kind: AgronomyEventKind;
  title: string;
  detail: string;
  priority: 'high' | 'medium' | 'info';
}

export interface SeasonCalendarResult {
  year: number;
  ageYears: number;
  ageClassLabel: string;
  weatherRegime: WeatherRegime;
  events: AgronomyCalendarEvent[];
  eventsByMonth: Record<number, AgronomyCalendarEvent[]>;
  summaryCounts: Record<AgronomyEventKind, number>;
}

const MONTH_STAGE_DATES: Record<string, { month: number; day: number }> = {
  AWAL_HUJAN: { month: 10, day: 15 },
  TENGAH_HUJAN: { month: 1, day: 15 },
  AKHIR_HUJAN: { month: 3, day: 20 },
};

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatDateIso(year: number, month: number, day: number): string {
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

function addDaysIso(isoDate: string, days: number): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some((p) => !Number.isFinite(p))) return isoDate;
  const d = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + days));
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function parseMonthFromIso(isoDate: string): number {
  const parts = isoDate.split('-').map(Number);
  if (parts.length >= 2 && parts[1] >= 1 && parts[1] <= 12) return parts[1];
  return 1;
}

function parseYearFromIso(isoDate: string): number {
  const parts = isoDate.split('-').map(Number);
  if (parts.length >= 1 && Number.isFinite(parts[0])) return parts[0];
  return new Date().getFullYear();
}

export function buildSeasonAgronomyCalendar(params: {
  block: CoffeeBlock;
  fertilizations: FertilizationLog[];
  fieldLogs: FieldLog[];
  year?: number;
  weatherRegimeOverride?: WeatherRegime;
}): SeasonCalendarResult {
  const year = params.year ?? new Date().getFullYear();
  const weatherRegime = params.weatherRegimeOverride ?? params.block.weatherRegime;
  const dose = calculatePrecisionCoffeeDose(params.block, year);
  const events: AgronomyCalendarEvent[] = [];

  // 1. Phenology & seasonal SOP milestones based on plant age class
  const isProductive = dose.ageClass.isProductive;
  const phenologySeeds: Array<{ month: number; day: number; title: string; detail: string }> = isProductive
    ? [
        {
          month: 2,
          day: 10,
          title: 'Pengisian Buah & Seleksi Wiwilan Air',
          detail: `${dose.ageClass.label}: Pertahankan 2–3 tunas produktif dan pantau kelembapan naungan agar karat daun tidak melonjak.`,
        },
        {
          month: 5,
          day: 12,
          title: 'Kesiapan Panen Petik Merah & Lelesan',
          detail: 'Mulai petik selektif ≥90% merah; siapkan lantai/para-para jemur dan jadwalkan pengumpulan racutan pasca-petik.',
        },
        {
          month: 8,
          day: 15,
          title: 'Pangkas Produksi & Pengaturan Naungan',
          detail: 'Pangkas cabang balik/sakit pasca-panen dan atur tajuk pohon penaung ke kisaran 30–40% cahaya.',
        },
        {
          month: 11,
          day: 18,
          title: 'Pembungaan Awal & Monitoring PBKo',
          detail: 'Pasang perangkap Brocap dan cek kelembapan tanah untuk menjaga keserempakan pembentukan bunga.',
        },
      ]
    : [
        {
          month: 3,
          day: 10,
          title: 'Seleksi Batang Utama & Pembentukan Tajuk',
          detail: `${dose.ageClass.label}: Pangkas wiwilan bawah agar nutrisi terfokus pada pembentukan cabang primer simetris.`,
        },
        {
          month: 6,
          day: 15,
          title: 'Mulsa Piringan & Proteksi Kemarau',
          detail: 'Tutup piringan batang dengan mulsa kulit kopi/serasah setebal 5–8 cm untuk menekan penguapan.',
        },
        {
          month: 9,
          day: 15,
          title: 'Evaluasi Pohon Penaung & Penyulaman',
          detail: 'Periksa persentase kematian bibit (sulam jika >5%) dan pastikan tanaman penaung sementara efektif.',
        },
      ];

  for (const ph of phenologySeeds) {
    events.push({
      id: `phen-${year}-${ph.month}-${ph.day}`,
      date: formatDateIso(year, ph.month, ph.day),
      month: ph.month,
      kind: 'phenology',
      title: ph.title,
      detail: ph.detail,
      priority: 'info',
    });
  }

  // 2. Scheduled fertilization split stages adjusted by weather regime
  for (const stage of dose.stageBreakdown) {
    const anchor = MONTH_STAGE_DATES[stage.stageCode] || { month: 1, day: 15 };
    const date = formatDateIso(year, anchor.month, anchor.day);
    const items: string[] = [];
    if (stage.ureaKg > 0) items.push(`Urea ${stage.ureaKg} kg`);
    if (stage.sp36Kg > 0) items.push(`SP-36 ${stage.sp36Kg} kg`);
    if (stage.kclKg > 0) items.push(`KCl ${stage.kclKg} kg`);
    if (stage.dolomitKg > 0) items.push(`Dolomit ${stage.dolomitKg} kg`);
    if (stage.borateKg > 0) items.push(`Borate ${stage.borateKg} kg`);

    let weatherNote = '';
    let priority: AgronomyCalendarEvent['priority'] = 'medium';
    if (weatherRegime === 'hujan_lebat') {
      weatherNote = ' Peringatan Hujan Lebat: pecah dosis & benamkan dangkal (tugal) agar tidak tercuci.';
      priority = 'high';
    } else if (weatherRegime === 'kemarau') {
      weatherNote = ' Peringatan Kemarau: tunda pupuk kimia kering hingga hujan turun; fokus mulsa & siram.';
      priority = 'high';
    }

    events.push({
      id: `fert-stage-${year}-${stage.stageCode}`,
      date,
      month: anchor.month,
      kind: 'fertilizer',
      title: stage.title,
      detail: `Target blok: ${items.join(', ')}.${stage.komposKg > 0 ? ` Kompos ${stage.komposKg} kg.` : ''}${weatherNote}`,
      priority,
    });
  }

  // 3. Weather regime advisory event for the current/upcoming window
  if (weatherRegime !== 'optimal') {
    const alertMonth = new Date().getMonth() + 1;
    const alertDay = Math.min(28, Math.max(1, new Date().getDate()));
    events.push({
      id: `weather-${year}-${weatherRegime}`,
      date: formatDateIso(year, alertMonth, alertDay),
      month: alertMonth,
      kind: 'weather_alert',
      title: weatherRegime === 'hujan_lebat' ? 'Waspada Rezim Hujan Lebat' : 'Waspada Rezim Kemarau Kering',
      detail:
        weatherRegime === 'hujan_lebat'
          ? 'Hindari tabur Urea di permukaan, tingkatkan drainase piringan, dan amankan penjemuran pasca-panen dengan atap plastik UV.'
          : 'Tunda aplikasi NPK/Urea granul kering, perkuat mulsa 5–8 cm, dan pantau gejala layu pucuk pada bibit muda.',
      priority: 'high',
    });
  }

  // 4. Fertilizer incompatibility wait dates (21-day Urea/NPK & 14-day SP-36 after Dolomit, or vice versa)
  for (const log of params.fertilizations) {
    const norm = log.fertilizerType.toLowerCase();
    const isLiming = norm.includes('dolomit') || norm.includes('kapur') || norm.includes('kalsit');
    const isNitrogen = norm.includes('urea') || norm.includes('za') || norm.includes('npk');
    const isPhosphate = norm.includes('sp-36') || norm.includes('sp36') || norm.includes('tsp') || norm.includes('rp');

    if (isLiming) {
      const safeUrea = addDaysIso(log.date, 21);
      if (parseYearFromIso(safeUrea) === year) {
        events.push({
          id: `gap-urea-${log.id}`,
          date: safeUrea,
          month: parseMonthFromIso(safeUrea),
          kind: 'conflict_wait',
          title: 'Batas Jeda Aman Urea/ZA/NPK (21 Hari)',
          detail: `Setelah ${log.fertilizerType} (${log.date}), aplikasi Urea/ZA/NPK baru aman mulai ${safeUrea} untuk mencegah penguapan amonia (NH₃).`,
          priority: 'high',
        });
      }
      const safeSp36 = addDaysIso(log.date, 14);
      if (parseYearFromIso(safeSp36) === year) {
        events.push({
          id: `gap-sp36-${log.id}`,
          date: safeSp36,
          month: parseMonthFromIso(safeSp36),
          kind: 'conflict_wait',
          title: 'Batas Jeda Aman SP-36 (14 Hari)',
          detail: `Setelah ${log.fertilizerType} (${log.date}), aplikasi SP-36 baru aman mulai ${safeSp36} untuk mencegah fiksasi fosfat.`,
          priority: 'medium',
        });
      }
    } else if (isNitrogen) {
      const safeLiming = addDaysIso(log.date, 21);
      if (parseYearFromIso(safeLiming) === year) {
        events.push({
          id: `gap-dol-n-${log.id}`,
          date: safeLiming,
          month: parseMonthFromIso(safeLiming),
          kind: 'conflict_wait',
          title: 'Batas Jeda Aman Dolomit pasca-Urea/NPK (21 Hari)',
          detail: `Setelah ${log.fertilizerType} (${log.date}), penaburan Dolomit/kapur aman mulai ${safeLiming}.`,
          priority: 'medium',
        });
      }
    } else if (isPhosphate) {
      const safeLiming = addDaysIso(log.date, 14);
      if (parseYearFromIso(safeLiming) === year) {
        events.push({
          id: `gap-dol-p-${log.id}`,
          date: safeLiming,
          month: parseMonthFromIso(safeLiming),
          kind: 'conflict_wait',
          title: 'Batas Jeda Aman Dolomit pasca-SP-36 (14 Hari)',
          detail: `Setelah ${log.fertilizerType} (${log.date}), penaburan Dolomit/kapur aman mulai ${safeLiming}.`,
          priority: 'medium',
        });
      }
    }
  }

  // 5. OPT & deficiency recheck dates from Field Logs
  for (const fl of params.fieldLogs) {
    if (fl.status === 'resolved' || !fl.recheckDate) continue;
    if (parseYearFromIso(fl.recheckDate) !== year) continue;
    events.push({
      id: `opt-${fl.id}`,
      date: fl.recheckDate,
      month: parseMonthFromIso(fl.recheckDate),
      kind: 'opt_recheck',
      title: `Cek Ulang: ${fl.targetName}`,
      detail: `Kategori ${fl.category === 'opt' ? 'OPT' : 'Hara'} · keparahan ${fl.severity === 'high' ? 'tinggi' : fl.severity === 'medium' ? 'sedang' : 'rendah'}.${fl.actionTaken ? ` Tindak lanjut: ${fl.actionTaken}` : ''}`,
      priority: fl.severity === 'high' ? 'high' : 'medium',
    });
  }

  events.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));

  const eventsByMonth: Record<number, AgronomyCalendarEvent[]> = {};
  for (let m = 1; m <= 12; m += 1) eventsByMonth[m] = [];
  const summaryCounts: Record<AgronomyEventKind, number> = {
    fertilizer: 0,
    conflict_wait: 0,
    opt_recheck: 0,
    phenology: 0,
    weather_alert: 0,
  };

  for (const ev of events) {
    eventsByMonth[ev.month].push(ev);
    summaryCounts[ev.kind] += 1;
  }

  return {
    year,
    ageYears: dose.ageYears,
    ageClassLabel: dose.ageClass.label,
    weatherRegime,
    events,
    eventsByMonth,
    summaryCounts,
  };
}

function escapeIcsText(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function toIcsDateCompact(isoDate: string): string {
  return isoDate.replace(/-/g, '').slice(0, 8);
}

/**
 * Generates an RFC 5545 compliant .ics calendar string compatible with Google Calendar,
 * Apple Calendar, and Outlook.
 */
export function buildAgronomyIcsCalendar(blockName: string, events: AgronomyCalendarEvent[]): string {
  const stamp = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Buku Pintar Kopi//Kalender Agronomi//ID',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${escapeIcsText(`Agronomi Kopi — ${blockName}`)}`,
    'X-WR-TIMEZONE:Asia/Jakarta',
  ];

  for (const ev of events) {
    const dtStart = toIcsDateCompact(ev.date);
    const dtEnd = toIcsDateCompact(addDaysIso(ev.date, 1));
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id}@bukupintarkopi.local`);
    lines.push(`DTSTAMP:${stamp}`);
    lines.push(`DTSTART;VALUE=DATE:${dtStart}`);
    lines.push(`DTEND;VALUE=DATE:${dtEnd}`);
    lines.push(`SUMMARY:${escapeIcsText(`[${blockName}] ${ev.title}`)}`);
    lines.push(`DESCRIPTION:${escapeIcsText(ev.detail)}`);
    lines.push('BEGIN:VALARM');
    lines.push('ACTION:DISPLAY');
    lines.push(`DESCRIPTION:${escapeIcsText(ev.title)}`);
    lines.push('TRIGGER:-P1D');
    lines.push('END:VALARM');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
