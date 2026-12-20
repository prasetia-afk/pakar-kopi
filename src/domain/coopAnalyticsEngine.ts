import type {
  CashbookEntry,
  CoffeeBlock,
  CoopAnnouncement,
  CoopDueRecord,
  CoopSettings,
  FertilizationLog,
  FieldLog,
  HarvestLog,
  TreatmentProgram,
  UserProfile,
} from '../types/coffee';
import { summarizeBlockFinancials } from './harvestCashbookEngine';
import { escapeCsvCell, todayIsoDate } from '../utils/formatters';

export const MONTH_FULL_ID = [
  'Januari',
  'Februari',
  'Maret',
  'April',
  'Mei',
  'Juni',
  'Juli',
  'Agustus',
  'September',
  'Oktober',
  'November',
  'Desember',
];

export interface DueCellEval {
  month: number;
  monthShortLabel: string;
  monthFullLabel: string;
  state: 'paid' | 'waived' | 'overdue' | 'upcoming';
  status: 'paid' | 'unpaid' | 'waived';
  amountIdr: number;
  paidAt?: string;
  note?: string;
}

export interface MemberDuesEvaluation {
  memberUid: string;
  year: number;
  cells: DueCellEval[];
  paidMonthsCount: number;
  waivedMonthsCount: number;
  settledMonthsCount: number;
  overdueMonths: number[];
  isArrears: boolean;
  totalPaidYearIdr: number;
}

export function evaluateMemberDues(
  memberUid: string,
  records: CoopDueRecord[],
  year: number,
  defaultAmountIdr: number,
  currentYear: number,
  currentMonth: number // 1..12
): MemberDuesEvaluation {
  const recMap = new Map<number, CoopDueRecord>();
  for (const r of records) {
    if (r.memberUid === memberUid && r.year === year) {
      recMap.set(r.month, r);
    }
  }

  const cells: DueCellEval[] = [];
  const overdueMonths: number[] = [];
  let paidMonthsCount = 0;
  let waivedMonthsCount = 0;
  let totalPaidYearIdr = 0;

  for (let m = 1; m <= 12; m++) {
    const rec = recMap.get(m);
    const amount = rec?.amountIdr ?? defaultAmountIdr;
    const rawStatus: DueCellEval['status'] = rec?.status ?? 'unpaid';
    let state: DueCellEval['state'] = 'upcoming';

    if (rawStatus === 'paid') {
      state = 'paid';
      paidMonthsCount += 1;
      totalPaidYearIdr += amount;
    } else if (rawStatus === 'waived') {
      state = 'waived';
      waivedMonthsCount += 1;
    } else if (year < currentYear || (year === currentYear && m <= currentMonth)) {
      state = 'overdue';
      overdueMonths.push(m);
    }

    cells.push({
      month: m,
      monthShortLabel: MONTH_FULL_ID[m - 1].slice(0, 3),
      monthFullLabel: MONTH_FULL_ID[m - 1],
      state,
      status: rawStatus,
      amountIdr: amount,
      paidAt: rec?.paidAt,
      note: rec?.note,
    });
  }

  return {
    memberUid,
    year,
    cells,
    paidMonthsCount,
    waivedMonthsCount,
    settledMonthsCount: paidMonthsCount + waivedMonthsCount,
    overdueMonths,
    isArrears: overdueMonths.length > 0,
    totalPaidYearIdr,
  };
}

export interface BlockBenchmarkRow {
  block: CoffeeBlock;
  totalCherryKg: number;
  totalGreenBeanKg: number;
  yieldGreenBeanKgPerHa: number;
  avgRedCherryPercent: number;
  netProfitIdr: number;
  hppPerKgGreenBean: number;
  activeOptCount: number;
}

export function buildResearchBenchmark(
  blocks: CoffeeBlock[],
  harvestsByBlock: Record<string, HarvestLog[]>,
  cashbookByBlock: Record<string, CashbookEntry[]>,
  fieldLogsByBlock: Record<string, FieldLog[]>,
  yearFilter: number | 'all' = 'all'
): {
  rows: BlockBenchmarkRow[];
  treatmentSummary: Array<{
    program: TreatmentProgram;
    label: string;
    blockCount: number;
    totalAreaHa: number;
    avgYieldGreenBeanKgPerHa: number;
    avgRedCherryPercent: number;
    avgNetProfitPerHa: number;
  }>;
} {
  const yearPrefix = yearFilter === 'all' ? null : `${yearFilter}-`;
  const matchYear = (dateStr?: string) => !yearPrefix || (typeof dateStr === 'string' && dateStr.startsWith(yearPrefix));

  const rows: BlockBenchmarkRow[] = blocks.map((block) => {
    const harvests = (harvestsByBlock[block.id] || []).filter((h) => matchYear(h.date));
    const cashbook = (cashbookByBlock[block.id] || []).filter((c) => matchYear(c.date));
    const logs = (fieldLogsByBlock[block.id] || []).filter((l) => matchYear(l.date));
    const fin = summarizeBlockFinancials(block.areaHa, harvests, cashbook);
    const activeOptCount = logs.filter((l) => l.status !== 'resolved' && l.category === 'opt').length;
    return {
      block,
      totalCherryKg: fin.totalCherryKg,
      totalGreenBeanKg: fin.totalGreenBeanKg,
      yieldGreenBeanKgPerHa: fin.yieldGreenBeanKgPerHa,
      avgRedCherryPercent: fin.avgRedCherryPercent,
      netProfitIdr: fin.netProfitIdr,
      hppPerKgGreenBean: fin.hppPerKgGreenBean,
      activeOptCount,
    };
  });

  const programLabels: Record<TreatmentProgram, string> = {
    terpadu_puslitkoka: 'Paket Agronomi Terpadu Puslitkoka',
    demplot_naungan: 'Demplot Naungan & PHT Terarah',
    kontrol_swadaya: 'Petak Kontrol Swadaya Petani',
  };

  const programs: TreatmentProgram[] = ['terpadu_puslitkoka', 'demplot_naungan', 'kontrol_swadaya'];
  const treatmentSummary = programs.map((prog) => {
    const matching = rows.filter((r) => r.block.treatmentProgram === prog);
    const totalArea = matching.reduce((s, r) => s + r.block.areaHa, 0);
    const totalGreen = matching.reduce((s, r) => s + r.totalGreenBeanKg, 0);
    const totalProfit = matching.reduce((s, r) => s + r.netProfitIdr, 0);
    const avgRed =
      matching.length > 0
        ? Number((matching.reduce((s, r) => s + r.avgRedCherryPercent, 0) / matching.length).toFixed(1))
        : 0;
    return {
      program: prog,
      label: programLabels[prog],
      blockCount: matching.length,
      totalAreaHa: Number(totalArea.toFixed(2)),
      avgYieldGreenBeanKgPerHa: totalArea > 0 ? Number((totalGreen / totalArea).toFixed(1)) : 0,
      avgRedCherryPercent: avgRed,
      avgNetProfitPerHa: totalArea > 0 ? Math.round(totalProfit / totalArea) : 0,
    };
  });

  return { rows, treatmentSummary };
}

export function buildDuesCsv(
  members: UserProfile[],
  dues: CoopDueRecord[],
  year: number,
  defaultAmountIdr: number,
  currentYear: number,
  currentMonth: number
): string {
  const header = ['UID', 'Nama', 'Desa', 'Kelompok Tani', 'Status Akun', ...MONTH_FULL_ID, 'Bulan Dibebaskan', 'Total Dibayar (Rp)', 'Catatan Iuran'];
  const lines = [header.map((h) => escapeCsvCell(h)).join(',')];

  for (const m of members) {
    const evalRes = evaluateMemberDues(m.uid, dues, year, defaultAmountIdr, currentYear, currentMonth);
    const notesJoined = evalRes.cells
      .filter((c) => c.note?.trim())
      .map((c) => `${c.monthShortLabel}: ${c.note!.trim()}`)
      .join(' | ');
    const cols = [
      escapeCsvCell(m.uid),
      escapeCsvCell(m.fullName || m.displayName || ''),
      escapeCsvCell(m.villageName || ''),
      escapeCsvCell(m.farmerGroup || ''),
      escapeCsvCell(m.approvalStatus),
      ...evalRes.cells.map((c) =>
        escapeCsvCell(
          c.state === 'paid'
            ? 'Lunas'
            : c.state === 'waived'
              ? 'Dibebaskan'
              : c.state === 'overdue'
                ? 'Tunggak'
                : 'Belum'
        )
      ),
      String(evalRes.waivedMonthsCount),
      String(evalRes.totalPaidYearIdr),
      escapeCsvCell(notesJoined),
    ];
    lines.push(cols.join(','));
  }

  return lines.join('\n');
}

export function buildResearchBenchmarkCsv(rows: BlockBenchmarkRow[]): string {
  const header = [
    'Blok Kebun',
    'Petani',
    'Desa',
    'Kelompok Tani',
    'Spesies',
    'Luas (ha)',
    'Elevasi (mdpl)',
    'Program Perlakuan',
    'Cherry Segar (kg)',
    'Green Bean 12,5% (kg)',
    'Produktivitas (kg GB/ha)',
    'Petik Merah (%)',
    'Laba Bersih (Rp)',
    'HPP (Rp/kg GB)',
    'OPT Aktif',
  ];
  const lines = [header.map((h) => escapeCsvCell(h)).join(',')];

  for (const r of rows) {
    lines.push(
      [
        escapeCsvCell(r.block.blockName),
        escapeCsvCell(r.block.farmerName),
        escapeCsvCell(r.block.villageName || ''),
        escapeCsvCell(r.block.farmerGroup || ''),
        escapeCsvCell(r.block.species),
        String(r.block.areaHa),
        String(r.block.elevationMdpl),
        escapeCsvCell(r.block.treatmentProgram || ''),
        String(r.totalCherryKg),
        String(r.totalGreenBeanKg),
        String(r.yieldGreenBeanKgPerHa),
        String(r.avgRedCherryPercent),
        String(r.netProfitIdr),
        String(r.hppPerKgGreenBean),
        String(r.activeOptCount),
      ].join(',')
    );
  }

  return lines.join('\n');
}

export function validateCoopSettingsInput(input: {
  coopName: string;
  defaultMonthlyAmountIdr: number;
  dueDayOfMonth: number;
}): {
  ok: boolean;
  error?: string;
  sanitized?: { coopName: string; defaultMonthlyAmountIdr: number; dueDayOfMonth: number };
} {
  const coopName = input.coopName.trim();
  if (coopName.length < 2) {
    return { ok: false, error: 'Nama koperasi minimal 2 karakter.' };
  }
  if (coopName.length > 150) {
    return { ok: false, error: 'Nama koperasi maksimal 150 karakter.' };
  }
  if (!Number.isFinite(input.defaultMonthlyAmountIdr) || input.defaultMonthlyAmountIdr < 0 || input.defaultMonthlyAmountIdr > 50000000) {
    return { ok: false, error: 'Nominal iuran bulanan harus di antara Rp 0 hingga Rp 50.000.000.' };
  }
  if (!Number.isFinite(input.dueDayOfMonth) || input.dueDayOfMonth < 1 || input.dueDayOfMonth > 28) {
    return { ok: false, error: 'Tanggal jatuh tempo iuran harus di antara tanggal 1 sampai 28.' };
  }
  return {
    ok: true,
    sanitized: {
      coopName,
      defaultMonthlyAmountIdr: Math.round(input.defaultMonthlyAmountIdr),
      dueDayOfMonth: Math.round(input.dueDayOfMonth),
    },
  };
}

export function validateUserProfileInput(input: {
  fullName: string;
  villageName?: string;
  farmerGroup?: string;
}): {
  ok: boolean;
  error?: string;
  sanitized?: { fullName: string; villageName: string; farmerGroup: string };
} {
  const fullName = input.fullName.trim();
  const villageName = (input.villageName || '').trim();
  const farmerGroup = (input.farmerGroup || '').trim();
  if (fullName.length < 1) {
    return { ok: false, error: 'Nama lengkap wajib diisi.' };
  }
  if (fullName.length > 120) {
    return { ok: false, error: 'Nama lengkap maksimal 120 karakter.' };
  }
  if (villageName.length > 120) {
    return { ok: false, error: 'Nama desa maksimal 120 karakter.' };
  }
  if (farmerGroup.length > 120) {
    return { ok: false, error: 'Nama kelompok tani maksimal 120 karakter.' };
  }
  return { ok: true, sanitized: { fullName, villageName, farmerGroup } };
}

export function validateAnnouncementInput(input: {
  title: string;
  body: string;
  category: string;
  eventDate?: string;
  location?: string;
  targetGroup?: string;
}): {
  ok: boolean;
  error?: string;
  sanitized?: {
    title: string;
    body: string;
    category: string;
    eventDate?: string;
    location?: string;
    targetGroup?: string;
  };
} {
  const title = input.title.trim();
  const body = input.body.trim();
  const category = (input.category.trim() || 'info');
  const eventDate = (input.eventDate || '').trim();
  const location = (input.location || '').trim();
  const targetGroup = (input.targetGroup || '').trim();

  if (title.length < 3 || title.length > 150) {
    return { ok: false, error: 'Judul pengumuman harus 3 hingga 150 karakter.' };
  }
  if (body.length < 3 || body.length > 2000) {
    return { ok: false, error: 'Isi pengumuman harus 3 hingga 2000 karakter.' };
  }
  if (category.length < 2 || category.length > 40) {
    return { ok: false, error: 'Kategori pengumuman harus 2 hingga 40 karakter.' };
  }
  if (location.length > 150) {
    return { ok: false, error: 'Lokasi maksimal 150 karakter.' };
  }
  if (targetGroup.length > 120) {
    return { ok: false, error: 'Sasaran kelompok tani maksimal 120 karakter.' };
  }
  return {
    ok: true,
    sanitized: {
      title,
      body,
      category,
      ...(eventDate ? { eventDate: eventDate.slice(0, 40) } : {}),
      ...(location ? { location } : {}),
      ...(targetGroup ? { targetGroup } : {}),
    },
  };
}

export function validateDueNote(note?: string): { ok: boolean; error?: string; sanitized: string } {
  const clean = (note || '').trim();
  if (clean.length > 300) {
    return { ok: false, error: 'Catatan iuran maksimal 300 karakter.', sanitized: clean.slice(0, 300) };
  }
  return { ok: true, sanitized: clean };
}

export function buildHarvestCsv(blockName: string, harvests: HarvestLog[]): string {
  const header = [
    'Tanggal',
    'Blok Kebun',
    'Cherry Segar (kg)',
    'Gabah HS (kg)',
    'Green Bean 12,5% (kg)',
    'Rendemen (%)',
    'Petik Merah (%)',
    'Cacat / Defect (%)',
    'Kadar Air (%)',
    'Metode Olah',
    'Satuan Harga',
    'Harga per kg (Rp)',
    'Omzet Kotor (Rp)',
    'Catatan',
  ];
  const lines = [header.map((h) => escapeCsvCell(h)).join(',')];

  for (const h of harvests) {
    const rendemen = h.cherryKg > 0 ? Number(((h.greenBeanKg / h.cherryKg) * 100).toFixed(1)) : 0;
    lines.push(
      [
        escapeCsvCell(h.date),
        escapeCsvCell(blockName),
        String(h.cherryKg),
        String(h.parchmentHsKg ?? ''),
        String(h.greenBeanKg),
        String(rendemen),
        String(h.redCherryPercent),
        String(h.defectPercent ?? ''),
        String(h.moisturePercent ?? ''),
        escapeCsvCell(h.processMethod),
        escapeCsvCell(h.priceUnit ?? ''),
        String(h.pricePerKgIdr ?? ''),
        String(h.grossRevenueIdr),
        escapeCsvCell(h.notes || ''),
      ].join(',')
    );
  }

  return lines.join('\n');
}

export function filterAnnouncementsForGroup(
  announcements: CoopAnnouncement[],
  memberFarmerGroup?: string
): { targeted: CoopAnnouncement[]; hiddenCount: number } {
  const normalizedMemberGroup = (memberFarmerGroup || '').trim().toLowerCase();
  const targeted: CoopAnnouncement[] = [];
  let hiddenCount = 0;

  for (const ann of announcements) {
    const target = (ann.targetGroup || '').trim().toLowerCase();
    const isForAll =
      !target ||
      target === 'semua' ||
      target === 'semua poktan' ||
      target === 'semua anggota' ||
      target === 'semua kelompok tani';
    if (
      isForAll ||
      (normalizedMemberGroup &&
        (target === normalizedMemberGroup ||
          target.includes(normalizedMemberGroup) ||
          normalizedMemberGroup.includes(target)))
    ) {
      targeted.push(ann);
    } else {
      hiddenCount += 1;
    }
  }

  return { targeted, hiddenCount };
}

export interface UpcomingReminderItem {
  id: string;
  kind: 'opt_recheck' | 'dues' | 'fertilizer_gap';
  title: string;
  subtitle: string;
  dueDateIso: string;
  daysFromNow: number;
  urgency: 'overdue' | 'soon' | 'upcoming';
  targetTab: 'dokter' | 'kebun' | 'beranda';
}

function diffDaysLocal(targetIso: string, todayIso: string): number {
  const parse = (s: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s.trim());
    if (!m) return NaN;
    return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  };
  const a = parse(targetIso);
  const b = parse(todayIso);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 999;
  return Math.round((a - b) / 86400000);
}

function addDaysIso(baseIso: string, days: number): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(baseIso.trim());
  if (!m) return baseIso;
  const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + days);
  return todayIsoDate(dt);
}

export function buildUpcomingReminders(input: {
  fieldLogs: FieldLog[];
  duesEval: MemberDuesEvaluation;
  coopSettings: CoopSettings;
  fertilizations: FertilizationLog[];
  now?: Date;
}): UpcomingReminderItem[] {
  const now = input.now || new Date();
  const todayIso = todayIsoDate(now);
  const items: UpcomingReminderItem[] = [];

  for (const log of input.fieldLogs) {
    if (log.status === 'resolved') continue;
    const dueIso = (log.recheckDate || log.date || '').slice(0, 10);
    if (!dueIso) continue;
    const days = diffDaysLocal(dueIso, todayIso);
    items.push({
      id: `recheck_${log.id}`,
      kind: 'opt_recheck',
      title: `Cek ulang: ${log.targetName}`,
      subtitle: `Skor bukti ${log.evidenceScore}% · ${log.affectedTreesCount ?? 0} pohon`,
      dueDateIso: dueIso,
      daysFromNow: days,
      urgency: days < 0 ? 'overdue' : days <= 7 ? 'soon' : 'upcoming',
      targetTab: 'dokter',
    });
  }

  const curMonthCell = input.duesEval.cells.find((c) => c.month === now.getMonth() + 1);
  if (input.duesEval.overdueMonths.length > 0) {
    const firstOverdueMonth = input.duesEval.overdueMonths[0];
    const dueIso = `${input.duesEval.year}-${String(firstOverdueMonth).padStart(2, '0')}-${String(
      Math.max(1, Math.min(28, input.coopSettings.dueDayOfMonth))
    ).padStart(2, '0')}`;
    const days = diffDaysLocal(dueIso, todayIso);
    items.push({
      id: `dues_overdue_${input.duesEval.year}_${firstOverdueMonth}`,
      kind: 'dues',
      title: `Iuran Koperasi (${input.duesEval.overdueMonths.length} bulan)`,
      subtitle: `Jatuh tempo tgl ${input.coopSettings.dueDayOfMonth} · ${input.coopSettings.coopName}`,
      dueDateIso: dueIso,
      daysFromNow: days,
      urgency: days <= 0 ? 'overdue' : 'soon',
      targetTab: 'beranda',
    });
  } else if (curMonthCell && curMonthCell.state === 'upcoming') {
    const dueIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      Math.max(1, Math.min(28, input.coopSettings.dueDayOfMonth))
    ).padStart(2, '0')}`;
    const days = diffDaysLocal(dueIso, todayIso);
    if (days <= 14) {
      items.push({
        id: `dues_upcoming_${dueIso}`,
        kind: 'dues',
        title: `Jatuh tempo iuran ${MONTH_FULL_ID[now.getMonth()]}`,
        subtitle: `Tgl ${input.coopSettings.dueDayOfMonth} · ${input.coopSettings.coopName}`,
        dueDateIso: dueIso,
        daysFromNow: days,
        urgency: days < 0 ? 'overdue' : days <= 7 ? 'soon' : 'upcoming',
        targetTab: 'beranda',
      });
    }
  }

  const latestDolomit = [...input.fertilizations]
    .filter((f) => f.fertilizerType.toLowerCase().includes('dolomit'))
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (latestDolomit) {
    const safeUreaIso = addDaysIso(latestDolomit.date, 21);
    const daysToSafeUrea = diffDaysLocal(safeUreaIso, todayIso);
    if (daysToSafeUrea >= 0 && daysToSafeUrea <= 21) {
      items.push({
        id: `fert_gap_${latestDolomit.id}`,
        kind: 'fertilizer_gap',
        title: 'Jeda aman setelah Dolomit (Urea)',
        subtitle: `Aplikasi Urea aman mulai ${safeUreaIso} (jeda 21 hari)`,
        dueDateIso: safeUreaIso,
        daysFromNow: daysToSafeUrea,
        urgency: daysToSafeUrea <= 3 ? 'soon' : 'upcoming',
        targetTab: 'kebun',
      });
    }
  }

  const rank = (u: UpcomingReminderItem['urgency']) => (u === 'overdue' ? 0 : u === 'soon' ? 1 : 2);
  return items.sort((a, b) => rank(a.urgency) - rank(b.urgency) || a.daysFromNow - b.daysFromNow);
}



