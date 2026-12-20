import type {
  CashbookEntry,
  CoffeeBlock,
  CoopDueRecord,
  FieldLog,
  HarvestLog,
  TreatmentProgram,
  UserProfile,
} from '../types/coffee';
import { summarizeBlockFinancials } from './harvestCashbookEngine';
import { escapeCsvCell } from '../utils/formatters';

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
  state: 'paid' | 'overdue' | 'upcoming';
  amountIdr: number;
  paidAt?: string;
}

export interface MemberDuesEvaluation {
  memberUid: string;
  year: number;
  cells: DueCellEval[];
  paidMonthsCount: number;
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
  let totalPaidYearIdr = 0;

  for (let m = 1; m <= 12; m++) {
    const rec = recMap.get(m);
    const amount = rec?.amountIdr ?? defaultAmountIdr;
    let state: DueCellEval['state'] = 'upcoming';

    if (rec?.status === 'paid' || rec?.status === 'waived') {
      state = 'paid';
      paidMonthsCount += 1;
      if (rec.status === 'paid') {
        totalPaidYearIdr += amount;
      }
    } else if (year < currentYear || (year === currentYear && m <= currentMonth)) {
      state = 'overdue';
      overdueMonths.push(m);
    }

    cells.push({
      month: m,
      monthShortLabel: MONTH_FULL_ID[m - 1].slice(0, 3),
      monthFullLabel: MONTH_FULL_ID[m - 1],
      state,
      amountIdr: amount,
      paidAt: rec?.paidAt,
    });
  }

  return {
    memberUid,
    year,
    cells,
    paidMonthsCount,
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
  const header = ['UID', 'Nama', 'Desa', 'Kelompok Tani', 'Status Akun', ...MONTH_FULL_ID, 'Total Dibayar (Rp)'];
  const lines = [header.map((h) => escapeCsvCell(h)).join(',')];

  for (const m of members) {
    const evalRes = evaluateMemberDues(m.uid, dues, year, defaultAmountIdr, currentYear, currentMonth);
    const cols = [
      escapeCsvCell(m.uid),
      escapeCsvCell(m.fullName || m.displayName || ''),
      escapeCsvCell(m.villageName || ''),
      escapeCsvCell(m.farmerGroup || ''),
      escapeCsvCell(m.approvalStatus),
      ...evalRes.cells.map((c) => escapeCsvCell(c.state === 'paid' ? 'Lunas' : c.state === 'overdue' ? 'Tunggak' : 'Belum')),
      String(evalRes.totalPaidYearIdr),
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


