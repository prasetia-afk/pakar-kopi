import * as XLSX from 'xlsx';
import {
  MONTH_FULL_ID,
  evaluateMemberDues,
  type BlockBenchmarkRow,
} from '../domain/coopAnalyticsEngine';
import type {
  CashbookEntry,
  CoopDueRecord,
  FertilizationLog,
  FieldLog,
  HarvestLog,
  UserProfile,
} from '../types/coffee';

export type ExcelCellValue = string | number | boolean | null | undefined;

export interface XlsxSheetSpec {
  name: string;
  headers: string[];
  rows: ExcelCellValue[][];
}

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

export function sanitizeExcelSheetName(name: string, fallback = 'Data'): string {
  const cleaned = (name || fallback).replace(/[\\/?*[\]:]/g, ' ').replace(/\s+/g, ' ').trim();
  return (cleaned || fallback).slice(0, 31);
}

export function sanitizeExcelCell(value: ExcelCellValue): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? value : '';
  if (typeof value === 'boolean') return value;
  const text = String(value);
  return FORMULA_PREFIX_RE.test(text) ? `'${text}` : text;
}

export function computeColumnWidths(headers: string[], rows: Array<Array<string | number | boolean>>): Array<{ wch: number }> {
  return headers.map((header, colIdx) => {
    let maxLen = header.length;
    for (const row of rows) {
      const val = row[colIdx];
      const len = val === null || val === undefined ? 0 : String(val).length;
      if (len > maxLen) maxLen = len;
    }
    return { wch: Math.min(48, Math.max(10, maxLen + 3)) };
  });
}

export function createXlsxWorkbook(sheets: XlsxSheetSpec[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  for (let i = 0; i < sheets.length; i++) {
    const spec = sheets[i];
    let sheetName = sanitizeExcelSheetName(spec.name, `Sheet${i + 1}`);
    if (usedNames.has(sheetName)) {
      const suffix = `_${i + 1}`;
      sheetName = `${sheetName.slice(0, 31 - suffix.length)}${suffix}`;
    }
    usedNames.add(sheetName);

    const safeHeaders = spec.headers.map((h) => String(sanitizeExcelCell(h)));
    const safeRows = spec.rows.map((r) => r.map((cell) => sanitizeExcelCell(cell)));
    const aoa: Array<Array<string | number | boolean>> = [safeHeaders, ...safeRows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!cols'] = computeColumnWidths(safeHeaders, safeRows);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  return wb;
}

export function sanitizeFilenamePart(raw: string): string {
  return (raw || 'data')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 60) || 'data';
}

export function downloadXlsxWorkbook(filename: string, sheets: XlsxSheetSpec[]): void {
  const safeName = filename.toLowerCase().endsWith('.xlsx') ? filename : `${filename}.xlsx`;
  const wb = createXlsxWorkbook(sheets);
  XLSX.writeFile(wb, safeName);
}

export function buildCashbookXlsxSheet(blockName: string, entries: CashbookEntry[]): XlsxSheetSpec {
  const ordered = [...entries].sort((a, b) => a.date.localeCompare(b.date));
  let running = 0;
  const rows = ordered.map((c) => {
    running += c.type === 'income' ? c.amountIdr : -c.amountIdr;
    return [
      c.date,
      blockName,
      c.type === 'income' ? 'Pemasukan' : 'Pengeluaran',
      c.category,
      c.description,
      c.type === 'income' ? Math.round(c.amountIdr) : 0,
      c.type === 'expense' ? Math.round(c.amountIdr) : 0,
      Math.round(running),
    ];
  });
  return {
    name: 'Buku Kas',
    headers: [
      'Tanggal',
      'Blok Kebun',
      'Tipe',
      'Kategori',
      'Uraian Transaksi',
      'Pemasukan (Rp)',
      'Pengeluaran (Rp)',
      'Saldo Berjalan (Rp)',
    ],
    rows,
  };
}

export function buildHarvestXlsxSheet(blockName: string, harvests: HarvestLog[]): XlsxSheetSpec {
  const rows = harvests.map((h) => {
    const rendemen = h.cherryKg > 0 ? Number(((h.greenBeanKg / h.cherryKg) * 100).toFixed(1)) : 0;
    return [
      h.date,
      blockName,
      h.cherryKg,
      h.parchmentHsKg ?? '',
      h.greenBeanKg,
      rendemen,
      h.redCherryPercent,
      h.defectPercent ?? '',
      h.moisturePercent ?? '',
      h.processMethod,
      h.priceUnit ?? '',
      h.pricePerKgIdr ?? '',
      Math.round(h.grossRevenueIdr),
      h.notes || '',
    ];
  });
  return {
    name: 'Riwayat Panen',
    headers: [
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
    ],
    rows,
  };
}

export function buildFertilizationXlsxSheet(
  blockName: string,
  logs: FertilizationLog[],
  stageLabels: Record<string, string>
): XlsxSheetSpec {
  return {
    name: 'Realisasi Pemupukan',
    headers: ['Tanggal', 'Blok Kebun', 'Tahap', 'Jenis Pupuk', 'Merek', 'Jumlah (kg)', 'Biaya (Rp)', 'Catatan'],
    rows: logs.map((log) => [
      log.date,
      blockName,
      stageLabels[log.stageCode] || log.stageCode,
      log.fertilizerType,
      log.brandName || '',
      log.totalKg,
      Math.round(log.totalCostIdr),
      log.notes || '',
    ]),
  };
}

export function buildDuesXlsxSheet(
  members: UserProfile[],
  dues: CoopDueRecord[],
  year: number,
  defaultMonthlyAmountIdr: number,
  currentYear: number,
  currentMonth: number
): XlsxSheetSpec {
  const rows = members
    .filter((m) => m.role !== 'researcher_admin')
    .map((m) => {
      const ev = evaluateMemberDues(m.uid, dues, year, defaultMonthlyAmountIdr, currentYear, currentMonth);
      const notesJoined = ev.cells
        .filter((c) => Boolean(c.note && c.note.trim()))
        .map((c) => `${c.monthShortLabel}: ${c.note!.trim()}`)
        .join(' | ');
      return [
        m.uid,
        m.fullName || m.displayName || '',
        m.villageName || '',
        m.farmerGroup || '',
        m.approvalStatus,
        ...ev.cells.map((c) =>
          c.state === 'paid'
            ? 'Lunas'
            : c.state === 'waived'
              ? 'Dibebaskan'
              : c.state === 'overdue'
                ? 'Tunggak'
                : 'Belum'
        ),
        ev.paidMonthsCount,
        ev.waivedMonthsCount,
        ev.overdueMonths.length,
        Math.round(ev.totalPaidYearIdr),
        notesJoined,
      ];
    });
  return {
    name: `Iuran ${year}`,
    headers: [
      'UID Anggota',
      'Nama Petani',
      'Desa',
      'Kelompok Tani',
      'Status Anggota',
      ...MONTH_FULL_ID,
      'Bulan Lunas',
      'Bulan Dibebaskan',
      'Bulan Tunggak',
      'Total Dibayar (Rp)',
      'Catatan Iuran',
    ],
    rows,
  };
}

export function buildBenchmarkXlsxSheets(
  rows: BlockBenchmarkRow[],
  treatmentSummary: Array<{
    label: string;
    blockCount: number;
    totalAreaHa: number;
    avgYieldGreenBeanKgPerHa: number;
    avgRedCherryPercent: number;
    avgNetProfitPerHa: number;
  }>
): XlsxSheetSpec[] {
  return [
    {
      name: 'Benchmark Blok',
      headers: [
        'Nama Blok',
        'Petani',
        'Desa',
        'Kelompok Tani',
        'Spesies',
        'Luas (ha)',
        'Elevasi (mdpl)',
        'Perlakuan Riset',
        'Total Cherry (kg)',
        'Total Green Bean (kg)',
        'Produktivitas (kg GB/ha)',
        'Petik Merah (%)',
        'Laba Bersih (Rp)',
        'HPP (Rp/kg GB)',
        'Kasus OPT Aktif',
      ],
      rows: rows.map((r) => [
        r.block.blockName,
        r.block.farmerName,
        r.block.villageName || '',
        r.block.farmerGroup || '',
        r.block.species,
        r.block.areaHa,
        r.block.elevationMdpl,
        r.block.treatmentProgram || '',
        r.totalCherryKg,
        r.totalGreenBeanKg,
        r.yieldGreenBeanKgPerHa,
        r.avgRedCherryPercent,
        Math.round(r.netProfitIdr),
        Math.round(r.hppPerKgGreenBean),
        r.activeOptCount,
      ]),
    },
    {
      name: 'Ringkasan Perlakuan',
      headers: [
        'Kelompok Perlakuan',
        'Jumlah Blok',
        'Total Luas (ha)',
        'Rata-rata Hasil (kg GB/ha)',
        'Rata-rata Petik Merah (%)',
        'Rata-rata Laba / ha (Rp)',
      ],
      rows: treatmentSummary.map((t) => [
        t.label,
        t.blockCount,
        t.totalAreaHa,
        t.avgYieldGreenBeanKgPerHa,
        t.avgRedCherryPercent,
        Math.round(t.avgNetProfitPerHa),
      ]),
    },
  ];
}

export function buildFieldLogXlsxSheet(blockName: string, logs: FieldLog[]): XlsxSheetSpec {
  return {
    name: 'Field Log',
    headers: [
      'Tanggal',
      'Blok Kebun',
      'Kategori',
      'Target / Diagnosis',
      'Skor Bukti (%)',
      'Keparahan',
      'Jumlah Pohon',
      'Tindakan',
      'Tgl Cek Ulang',
      'Status',
      'Catatan',
    ],
    rows: logs.map((l) => [
      l.date,
      blockName,
      l.category === 'opt' ? 'OPT / Hama Penyakit' : 'Defisiensi Hara',
      l.targetName,
      l.evidenceScore,
      l.severity === 'high' ? 'Tinggi' : l.severity === 'medium' ? 'Sedang' : 'Rendah',
      l.affectedTreesCount ?? 0,
      l.actionTaken || '',
      l.recheckDate || '',
      l.status === 'resolved' ? 'Terkendali' : l.status === 'monitoring' ? 'Pemantauan' : 'Aktif',
      l.notes || '',
    ]),
  };
}
