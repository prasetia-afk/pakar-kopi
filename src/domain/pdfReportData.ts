import { getCultivarById } from './coffeeCultivars';
import { buildResearchBenchmark, evaluateMemberDues, MONTH_FULL_ID } from './coopAnalyticsEngine';
import { summarizeBlockFinancialsByYear } from './harvestCashbookEngine';
import type {
  CashbookEntry,
  CoffeeBlock,
  CoopAnnouncement,
  CoopDueRecord,
  CoopSettings,
  FertilizationLog,
  FieldLog,
  HarvestLog,
  UserProfile,
} from '../types/coffee';

export interface ReportSignatory {
  id: string;
  name: string;
  role: string;
}

export interface ReportApprovalOptions {
  city?: string;
  dateIso?: string;
  signatories: ReportSignatory[];
}

export function sanitizeReportApproval(options?: Partial<ReportApprovalOptions> | null): ReportApprovalOptions {
  if (!options) {
    return { signatories: [] };
  }
  const signatories = (options.signatories || [])
    .map((s, idx) => ({
      id: s.id || `sig_${idx}`,
      name: (s.name || '').trim().slice(0, 120),
      role: (s.role || '').trim().slice(0, 120),
    }))
    .filter((s) => s.name.length > 0 || s.role.length > 0);
  const city = (options.city || '').trim().slice(0, 80);
  const dateIso = (options.dateIso || '').trim().slice(0, 20);
  return {
    ...(city ? { city } : {}),
    ...(dateIso ? { dateIso } : {}),
    signatories,
  };
}

export interface FarmerCategoryBreakdown {
  category: string;
  totalIdr: number;
  count: number;
  sharePercent: number;
}

export interface FarmerCashflowPdfModel {
  generatedAtIso: string;
  periodLabel: string;
  block: {
    blockName: string;
    farmerName: string;
    villageName: string;
    farmerGroup: string;
    speciesLabel: string;
    cultivarName: string;
    areaHa: number;
    treeCount: number;
    elevationMdpl: number;
  };
  totals: {
    incomeIdr: number;
    expenseIdr: number;
    netProfitIdr: number;
    transactionCount: number;
    incomeCount: number;
    expenseCount: number;
    savingsRatePercent: number | null;
    harvestCount: number;
    totalCherryKg: number;
    totalParchmentHsKg: number;
    totalGreenBeanKg: number;
    avgRedCherryPercent: number;
    yieldGreenBeanKgPerHa: number;
    hppPerKgGreenBean: number;
  };
  monthlySeries: Array<{
    monthKey: string;
    label: string;
    incomeIdr: number;
    expenseIdr: number;
    netProfitIdr: number;
    cherryKg: number;
    greenBeanKg: number;
  }>;
  incomeCategories: FarmerCategoryBreakdown[];
  expenseCategories: FarmerCategoryBreakdown[];
  transactions: Array<{
    date: string;
    type: 'income' | 'expense';
    category: string;
    description: string;
    amountIdr: number;
    runningBalanceIdr: number;
  }>;
  harvests: Array<{
    date: string;
    cherryKg: number;
    parchmentHsKg: number;
    greenBeanKg: number;
    redCherryPercent: number;
    processMethod: string;
    moisturePercent?: number;
    grossRevenueIdr: number;
    notes?: string;
  }>;
  fertilizationsSummary: {
    count: number;
    totalKg: number;
    totalCostIdr: number;
  };
  hasAnyData: boolean;
}

function formatSpeciesDisplay(species?: string): string {
  const s = (species || '').toLowerCase();
  if (s === 'arabika') return 'Arabika';
  if (s === 'robusta') return 'Robusta';
  if (s === 'liberika') return 'Liberika';
  if (s === 'tidak_diketahui') return 'Tidak Diketahui / Campur';
  return species || '-';
}

function buildCategoryBreakdown(entries: CashbookEntry[], type: 'income' | 'expense'): FarmerCategoryBreakdown[] {
  const filtered = entries.filter((e) => e.type === type);
  const totalAll = filtered.reduce((s, e) => s + e.amountIdr, 0);
  const map = new Map<string, { totalIdr: number; count: number }>();
  for (const e of filtered) {
    const key = e.category?.trim() || 'Lainnya';
    const cur = map.get(key) || { totalIdr: 0, count: 0 };
    cur.totalIdr += e.amountIdr;
    cur.count += 1;
    map.set(key, cur);
  }
  return [...map.entries()]
    .map(([category, val]) => ({
      category,
      totalIdr: Math.round(val.totalIdr),
      count: val.count,
      sharePercent: totalAll > 0 ? Number(((val.totalIdr / totalAll) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.totalIdr - a.totalIdr);
}

export function buildFarmerCashflowPdfModel(input: {
  block: CoffeeBlock;
  harvests: HarvestLog[];
  cashbook: CashbookEntry[];
  fertilizations?: FertilizationLog[];
  periodYear: number | 'all';
  cashTypeFilter?: 'all' | 'income' | 'expense';
  cashSearch?: string;
  generatedAtIso?: string;
}): FarmerCashflowPdfModel {
  const { block, periodYear } = input;
  const yearPrefix = periodYear === 'all' ? null : `${periodYear}-`;
  const matchYear = (date?: string) => !yearPrefix || (typeof date === 'string' && date.startsWith(yearPrefix));
  const q = (input.cashSearch || '').trim().toLowerCase();

  const filteredHarvests = input.harvests
    .filter((h) => matchYear(h.date))
    .sort((a, b) => a.date.localeCompare(b.date));

  const filteredCash = input.cashbook
    .filter((c) => matchYear(c.date))
    .filter((c) => (!input.cashTypeFilter || input.cashTypeFilter === 'all' ? true : c.type === input.cashTypeFilter))
    .filter((c) => (!q ? true : `${c.description} ${c.category}`.toLowerCase().includes(q)))
    .sort((a, b) => a.date.localeCompare(b.date));

  const filteredFerts = (input.fertilizations || []).filter((f) => matchYear(f.date));
  const fin = summarizeBlockFinancialsByYear(block.areaHa, filteredHarvests, filteredCash, 'all');

  let running = 0;
  const transactions = filteredCash.map((c) => {
    running += c.type === 'income' ? c.amountIdr : -c.amountIdr;
    return {
      date: c.date,
      type: c.type,
      category: c.category,
      description: c.description,
      amountIdr: Math.round(c.amountIdr),
      runningBalanceIdr: Math.round(running),
    };
  });

  const incomeCount = filteredCash.filter((c) => c.type === 'income').length;
  const expenseCount = filteredCash.filter((c) => c.type === 'expense').length;
  const totalParchmentHsKg = Number(
    filteredHarvests.reduce((s, h) => s + (h.parchmentHsKg ?? 0), 0).toFixed(1)
  );
  const cultivar = getCultivarById(block.cultivarId);
  const savingsRatePercent =
    fin.totalIncomeIdr > 0
      ? Number((((fin.totalIncomeIdr - fin.totalExpenseIdr) / fin.totalIncomeIdr) * 100).toFixed(1))
      : null;

  const filterSuffixParts: string[] = [];
  if (input.cashTypeFilter === 'income') filterSuffixParts.push('Hanya Pemasukan');
  if (input.cashTypeFilter === 'expense') filterSuffixParts.push('Hanya Pengeluaran');
  if (q) filterSuffixParts.push(`Pencarian "${q}"`);

  const basePeriod = periodYear === 'all' ? 'Semua Tahun (Kumulatif)' : `Tahun ${periodYear}`;
  const periodLabel =
    filterSuffixParts.length > 0 ? `${basePeriod} · ${filterSuffixParts.join(' · ')}` : basePeriod;

  return {
    generatedAtIso: input.generatedAtIso || new Date().toISOString(),
    periodLabel,
    block: {
      blockName: block.blockName,
      farmerName: block.farmerName,
      villageName: block.villageName || '-',
      farmerGroup: block.farmerGroup || '-',
      speciesLabel: formatSpeciesDisplay(block.species),
      cultivarName: cultivar.name,
      areaHa: block.areaHa,
      treeCount: block.treeCount,
      elevationMdpl: block.elevationMdpl,
    },
    totals: {
      incomeIdr: fin.totalIncomeIdr,
      expenseIdr: fin.totalExpenseIdr,
      netProfitIdr: fin.netProfitIdr,
      transactionCount: filteredCash.length,
      incomeCount,
      expenseCount,
      savingsRatePercent,
      harvestCount: filteredHarvests.length,
      totalCherryKg: fin.totalCherryKg,
      totalParchmentHsKg,
      totalGreenBeanKg: fin.totalGreenBeanKg,
      avgRedCherryPercent: fin.avgRedCherryPercent,
      yieldGreenBeanKgPerHa: fin.yieldGreenBeanKgPerHa,
      hppPerKgGreenBean: fin.hppPerKgGreenBean,
    },
    monthlySeries: fin.monthlySeries.map((m) => ({
      monthKey: m.monthKey,
      label: m.label,
      incomeIdr: m.incomeIdr,
      expenseIdr: m.expenseIdr,
      netProfitIdr: m.netProfitIdr,
      cherryKg: m.cherryKg,
      greenBeanKg: m.greenBeanKg,
    })),
    incomeCategories: buildCategoryBreakdown(filteredCash, 'income'),
    expenseCategories: buildCategoryBreakdown(filteredCash, 'expense'),
    transactions,
    harvests: filteredHarvests.map((h) => ({
      date: h.date,
      cherryKg: h.cherryKg,
      parchmentHsKg: h.parchmentHsKg ?? 0,
      greenBeanKg: h.greenBeanKg,
      redCherryPercent: h.redCherryPercent,
      processMethod: h.processMethod,
      moisturePercent: h.moisturePercent,
      grossRevenueIdr: h.grossRevenueIdr,
      notes: h.notes,
    })),
    fertilizationsSummary: {
      count: filteredFerts.length,
      totalKg: Number(filteredFerts.reduce((s, f) => s + f.totalKg, 0).toFixed(1)),
      totalCostIdr: Math.round(filteredFerts.reduce((s, f) => s + f.totalCostIdr, 0)),
    },
    hasAnyData: filteredCash.length > 0 || filteredHarvests.length > 0,
  };
}

export interface ResearcherPdfModel {
  generatedAtIso: string;
  coopSettings: CoopSettings;
  benchmarkPeriodLabel: string;
  speciesFilterLabel: string;
  duesYear: number;
  summary: {
    totalMembers: number;
    approvedMembers: number;
    pendingMembers: number;
    suspendedMembers: number;
    rejectedMembers: number;
    totalBlocks: number;
    archivedBlocks: number;
    totalAreaHa: number;
    totalTrees: number;
    totalCherryKg: number;
    totalGreenBeanKg: number;
    avgYieldGreenBeanKgPerHa: number;
    totalNetProfitIdr: number;
    activeOptCases: number;
    totalDuesCollectedYearIdr: number;
    membersWithArrearsCount: number;
  };
  treatmentSummary: Array<{
    label: string;
    blockCount: number;
    totalAreaHa: number;
    avgYieldGreenBeanKgPerHa: number;
    avgRedCherryPercent: number;
    avgNetProfitPerHa: number;
  }>;
  blocksDetail: Array<{
    blockName: string;
    farmerName: string;
    villageName: string;
    farmerGroup: string;
    species: string;
    cultivarName: string;
    areaHa: number;
    treeCount: number;
    elevationMdpl: number;
    soilType: string;
    soilPh: string;
    shadePercent: string;
    treatmentProgram: string;
    isArchived: boolean;
    totalCherryKg: number;
    totalGreenBeanKg: number;
    yieldGreenBeanKgPerHa: number;
    avgRedCherryPercent: number;
    netProfitIdr: number;
    hppPerKgGreenBean: number;
    activeOptCount: number;
  }>;
  membersDetail: Array<{
    name: string;
    email: string;
    villageName: string;
    farmerGroup: string;
    roleLabel: string;
    statusLabel: string;
    overdueMonthsCount: number;
    rejectionReason: string;
  }>;
  duesMatrix: Array<{
    name: string;
    villageName: string;
    months: Array<'paid' | 'waived' | 'overdue' | 'upcoming'>;
    paidCount: number;
    waivedCount: number;
    overdueCount: number;
    totalPaidIdr: number;
  }>;
  optCases: Array<{
    date: string;
    targetName: string;
    blockName: string;
    villageName: string;
    severity: string;
    evidenceScore: number;
    affectedTreesCount: number;
    status: string;
    actionTaken: string;
    recheckDate: string;
  }>;
  announcements: Array<{
    title: string;
    category: string;
    targetGroup: string;
    eventDate: string;
    location: string;
    body: string;
  }>;
}

export function buildResearcherPdfModel(input: {
  coopSettings: CoopSettings;
  members: UserProfile[];
  blocks: CoffeeBlock[];
  harvestsByBlock: Record<string, HarvestLog[]>;
  cashbookByBlock: Record<string, CashbookEntry[]>;
  fieldLogsByBlock: Record<string, FieldLog[]>;
  dues: CoopDueRecord[];
  announcements: CoopAnnouncement[];
  benchmarkYear: number | 'all';
  speciesFilter: string;
  duesYear: number;
  currentYear: number;
  currentMonth: number;
  generatedAtIso?: string;
}): ResearcherPdfModel {
  const {
    coopSettings,
    members,
    blocks,
    harvestsByBlock,
    cashbookByBlock,
    fieldLogsByBlock,
    dues,
    announcements,
    benchmarkYear,
    speciesFilter,
    duesYear,
    currentYear,
    currentMonth,
  } = input;

  const filteredBlocks =
    speciesFilter === 'all' ? blocks : blocks.filter((b) => b.species === speciesFilter);
  const bench = buildResearchBenchmark(
    filteredBlocks,
    harvestsByBlock,
    cashbookByBlock,
    fieldLogsByBlock,
    benchmarkYear
  );

  const farmerMembers = members.filter((m) => m.role !== 'researcher_admin');
  let totalDuesCollectedYearIdr = 0;
  let membersWithArrearsCount = 0;
  const duesMatrix = farmerMembers.map((m) => {
    const evalRes = evaluateMemberDues(
      m.uid,
      dues,
      duesYear,
      coopSettings.defaultMonthlyAmountIdr,
      currentYear,
      currentMonth
    );
    totalDuesCollectedYearIdr += evalRes.totalPaidYearIdr;
    if (evalRes.isArrears) membersWithArrearsCount += 1;
    return {
      name: m.fullName || m.displayName || m.email,
      villageName: m.villageName || '-',
      months: evalRes.cells.map((c) => c.state),
      paidCount: evalRes.paidMonthsCount,
      waivedCount: evalRes.waivedMonthsCount,
      overdueCount: evalRes.overdueMonths.length,
      totalPaidIdr: evalRes.totalPaidYearIdr,
    };
  });

  const optCases = Object.entries(fieldLogsByBlock)
    .flatMap(([blockId, logs]) => {
      const blk = blocks.find((b) => b.id === blockId);
      return logs
        .filter((l) => l.status !== 'resolved' && l.category === 'opt')
        .map((l) => ({
          date: l.date,
          targetName: l.targetName,
          blockName: blk?.blockName || blockId,
          villageName: blk?.villageName || '-',
          severity: l.severity === 'high' ? 'Tinggi' : l.severity === 'medium' ? 'Sedang' : 'Rendah',
          evidenceScore: l.evidenceScore,
          affectedTreesCount: l.affectedTreesCount ?? 0,
          status: l.status === 'monitoring' ? 'Pemantauan' : 'Aktif',
          actionTaken: l.actionTaken || '-',
          recheckDate: l.recheckDate || '-',
        }));
    })
    .sort((a, b) => b.date.localeCompare(a.date));

  const totalAreaHa = Number(filteredBlocks.reduce((s, b) => s + b.areaHa, 0).toFixed(2));
  const totalTrees = filteredBlocks.reduce((s, b) => s + b.treeCount, 0);
  const totalCherryKg = Number(bench.rows.reduce((s, r) => s + r.totalCherryKg, 0).toFixed(1));
  const totalGreenBeanKg = Number(bench.rows.reduce((s, r) => s + r.totalGreenBeanKg, 0).toFixed(1));
  const totalNetProfitIdr = Math.round(bench.rows.reduce((s, r) => s + r.netProfitIdr, 0));

  const arrearsByUid = new Map<string, number>();
  for (const row of farmerMembers) {
    const evalRes = evaluateMemberDues(
      row.uid,
      dues,
      duesYear,
      coopSettings.defaultMonthlyAmountIdr,
      currentYear,
      currentMonth
    );
    arrearsByUid.set(row.uid, evalRes.overdueMonths.length);
  }

  return {
    generatedAtIso: input.generatedAtIso || new Date().toISOString(),
    coopSettings,
    benchmarkPeriodLabel: benchmarkYear === 'all' ? 'Semua Tahun (Kumulatif)' : `Tahun ${benchmarkYear}`,
    speciesFilterLabel: speciesFilter === 'all' ? 'Semua Spesies' : formatSpeciesDisplay(speciesFilter),
    duesYear,
    summary: {
      totalMembers: members.length,
      approvedMembers: members.filter((m) => m.approvalStatus === 'approved').length,
      pendingMembers: members.filter((m) => m.approvalStatus === 'pending').length,
      suspendedMembers: members.filter((m) => m.approvalStatus === 'suspended').length,
      rejectedMembers: members.filter((m) => m.approvalStatus === 'rejected').length,
      totalBlocks: filteredBlocks.length,
      archivedBlocks: filteredBlocks.filter((b) => Boolean(b.isArchived)).length,
      totalAreaHa,
      totalTrees,
      totalCherryKg,
      totalGreenBeanKg,
      avgYieldGreenBeanKgPerHa: totalAreaHa > 0 ? Number((totalGreenBeanKg / totalAreaHa).toFixed(1)) : 0,
      totalNetProfitIdr,
      activeOptCases: optCases.length,
      totalDuesCollectedYearIdr,
      membersWithArrearsCount,
    },
    treatmentSummary: bench.treatmentSummary.map((t) => ({
      label: t.label,
      blockCount: t.blockCount,
      totalAreaHa: t.totalAreaHa,
      avgYieldGreenBeanKgPerHa: t.avgYieldGreenBeanKgPerHa,
      avgRedCherryPercent: t.avgRedCherryPercent,
      avgNetProfitPerHa: t.avgNetProfitPerHa,
    })),
    blocksDetail: bench.rows.map((r) => ({
      blockName: r.block.blockName,
      farmerName: r.block.farmerName,
      villageName: r.block.villageName || '-',
      farmerGroup: r.block.farmerGroup || '-',
      species: formatSpeciesDisplay(r.block.species),
      cultivarName: getCultivarById(r.block.cultivarId).name.split('(')[0].trim(),
      areaHa: r.block.areaHa,
      treeCount: r.block.treeCount,
      elevationMdpl: r.block.elevationMdpl,
      soilType: r.block.soilType,
      soilPh: r.block.soilPh !== undefined ? String(r.block.soilPh) : '-',
      shadePercent: r.block.shadePercent !== undefined ? `${r.block.shadePercent}%` : '-',
      treatmentProgram: r.block.treatmentProgram,
      isArchived: Boolean(r.block.isArchived),
      totalCherryKg: r.totalCherryKg,
      totalGreenBeanKg: r.totalGreenBeanKg,
      yieldGreenBeanKgPerHa: r.yieldGreenBeanKgPerHa,
      avgRedCherryPercent: r.avgRedCherryPercent,
      netProfitIdr: r.netProfitIdr,
      hppPerKgGreenBean: r.hppPerKgGreenBean,
      activeOptCount: r.activeOptCount,
    })),
    membersDetail: members.map((m) => ({
      name: m.fullName || m.displayName || m.email,
      email: m.email,
      villageName: m.villageName || '-',
      farmerGroup: m.farmerGroup || '-',
      roleLabel: m.role === 'researcher_admin' ? 'Peneliti / Admin' : 'Petani Binaan',
      statusLabel:
        m.approvalStatus === 'approved'
          ? 'Aktif'
          : m.approvalStatus === 'pending'
            ? 'Menunggu'
            : m.approvalStatus === 'suspended'
              ? 'Dibekukan'
              : 'Ditolak',
      overdueMonthsCount: arrearsByUid.get(m.uid) || 0,
      rejectionReason: m.rejectionReason || '',
    })),
    duesMatrix,
    optCases,
    announcements: announcements.map((a) => ({
      title: a.title,
      category: a.category,
      targetGroup: a.targetGroup || 'Semua Poktan',
      eventDate: a.eventDate || '-',
      location: a.location || '-',
      body: a.body,
    })),
  };
}

export { MONTH_FULL_ID };
