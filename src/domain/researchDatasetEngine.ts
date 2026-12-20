import type {
  CashbookEntry,
  CoffeeBlock,
  FertilizationLog,
  FieldLog,
  HarvestLog,
  PostHarvestLog,
} from '../types/coffee';
import { KIOSK_PRODUCTS, inferKioskKeyFromFertilizerName } from './fertilizerEngine';
import { analyzePostHarvestBatch } from './postHarvestEngine';
import { escapeCsvCell } from '../utils/formatters';
import type { XlsxSheetSpec } from '../utils/xlsxExport';

export interface ResearchDatasetRow {
  block_id: string;
  block_name: string;
  farmer_name: string;
  village_name: string;
  farmer_group: string;
  season_year: number;
  species: string;
  cultivar_id: string;
  treatment_program: string;
  area_ha: number;
  tree_count: number;
  elevation_mdpl: number;
  plant_year: number;
  soil_type: string;
  soil_ph: number | null;
  topography: string;
  shade_percent: number | null;
  weather_regime: string;
  fert_event_count: number;
  fert_n_kg: number;
  fert_p2o5_kg: number;
  fert_k2o_kg: number;
  fert_mgo_kg: number;
  fert_b2o3_kg: number;
  fert_kompos_kg: number;
  fert_cost_idr: number;
  harvest_event_count: number;
  total_cherry_kg: number;
  total_green_bean_kg: number;
  yield_gb_kg_per_ha: number;
  avg_red_cherry_pct: number;
  avg_moisture_pct: number | null;
  avg_defect_pct: number | null;
  post_harvest_batches: number;
  avg_drying_shrink_pct: number | null;
  avg_storage_shrink_pct: number | null;
  total_income_idr: number;
  total_expense_idr: number;
  net_profit_idr: number;
  hpp_idr_per_kg_gb: number;
  opt_event_count: number;
  opt_affected_trees: number;
  opt_incidence_pct: number;
  opt_high_severity_count: number;
  deficiency_event_count: number;
}

export const RESEARCH_DATASET_HEADERS: Array<keyof ResearchDatasetRow> = [
  'block_id',
  'block_name',
  'farmer_name',
  'village_name',
  'farmer_group',
  'season_year',
  'species',
  'cultivar_id',
  'treatment_program',
  'area_ha',
  'tree_count',
  'elevation_mdpl',
  'plant_year',
  'soil_type',
  'soil_ph',
  'topography',
  'shade_percent',
  'weather_regime',
  'fert_event_count',
  'fert_n_kg',
  'fert_p2o5_kg',
  'fert_k2o_kg',
  'fert_mgo_kg',
  'fert_b2o3_kg',
  'fert_kompos_kg',
  'fert_cost_idr',
  'harvest_event_count',
  'total_cherry_kg',
  'total_green_bean_kg',
  'yield_gb_kg_per_ha',
  'avg_red_cherry_pct',
  'avg_moisture_pct',
  'avg_defect_pct',
  'post_harvest_batches',
  'avg_drying_shrink_pct',
  'avg_storage_shrink_pct',
  'total_income_idr',
  'total_expense_idr',
  'net_profit_idr',
  'hpp_idr_per_kg_gb',
  'opt_event_count',
  'opt_affected_trees',
  'opt_incidence_pct',
  'opt_high_severity_count',
  'deficiency_event_count',
];

export const RESEARCH_DATASET_CODEBOOK: Array<{
  variable: keyof ResearchDatasetRow;
  type: string;
  unit: string;
  description: string;
}> = [
  { variable: 'block_id', type: 'string', unit: '-', description: 'ID unik blok kebun' },
  { variable: 'block_name', type: 'string', unit: '-', description: 'Nama blok kebun' },
  { variable: 'farmer_name', type: 'string', unit: '-', description: 'Nama pemilik blok' },
  { variable: 'village_name', type: 'string', unit: '-', description: 'Desa/lokasi blok' },
  { variable: 'farmer_group', type: 'string', unit: '-', description: 'Kelompok tani' },
  { variable: 'season_year', type: 'integer', unit: 'tahun', description: 'Tahun musim data' },
  { variable: 'species', type: 'categorical', unit: '-', description: 'arabika | robusta | liberika' },
  { variable: 'cultivar_id', type: 'categorical', unit: '-', description: 'Kode varietas/klon' },
  { variable: 'treatment_program', type: 'categorical', unit: '-', description: 'terpadu_puslitkoka | demplot_naungan | kontrol_swadaya' },
  { variable: 'area_ha', type: 'numeric', unit: 'ha', description: 'Luas blok kebun' },
  { variable: 'tree_count', type: 'integer', unit: 'pohon', description: 'Jumlah populasi pohon kopi' },
  { variable: 'elevation_mdpl', type: 'numeric', unit: 'mdpl', description: 'Elevasi lahan' },
  { variable: 'plant_year', type: 'integer', unit: 'tahun', description: 'Tahun tanam' },
  { variable: 'soil_type', type: 'categorical', unit: '-', description: 'Jenis tanah utama' },
  { variable: 'soil_ph', type: 'numeric', unit: 'pH', description: 'Nilai pH tanah (kosong jika belum diuji)' },
  { variable: 'topography', type: 'categorical', unit: '-', description: 'datar | bergelombang | berbukit' },
  { variable: 'shade_percent', type: 'numeric', unit: '%', description: 'Persentase naungan tajuk' },
  { variable: 'weather_regime', type: 'categorical', unit: '-', description: 'optimal | hujan_lebat | kemarau' },
  { variable: 'fert_event_count', type: 'integer', unit: 'kejadian', description: 'Jumlah aplikasi pemupukan tercatat' },
  { variable: 'fert_n_kg', type: 'numeric', unit: 'kg N', description: 'Total unsur hara Nitrogen murni' },
  { variable: 'fert_p2o5_kg', type: 'numeric', unit: 'kg P2O5', description: 'Total unsur hara Fosfat' },
  { variable: 'fert_k2o_kg', type: 'numeric', unit: 'kg K2O', description: 'Total unsur hara Kalium' },
  { variable: 'fert_mgo_kg', type: 'numeric', unit: 'kg MgO', description: 'Total unsur hara Magnesium' },
  { variable: 'fert_b2o3_kg', type: 'numeric', unit: 'kg B2O3', description: 'Total unsur hara Boron' },
  { variable: 'fert_kompos_kg', type: 'numeric', unit: 'kg', description: 'Total bobot pupuk organik/kompos' },
  { variable: 'fert_cost_idr', type: 'numeric', unit: 'IDR', description: 'Total biaya pemupukan' },
  { variable: 'harvest_event_count', type: 'integer', unit: 'kejadian', description: 'Jumlah catatan panen' },
  { variable: 'total_cherry_kg', type: 'numeric', unit: 'kg', description: 'Total bobot cherry segar' },
  { variable: 'total_green_bean_kg', type: 'numeric', unit: 'kg', description: 'Total green bean 12,5% KA' },
  { variable: 'yield_gb_kg_per_ha', type: 'numeric', unit: 'kg/ha', description: 'Produktivitas green bean per hektare' },
  { variable: 'avg_red_cherry_pct', type: 'numeric', unit: '%', description: 'Rata-rata bobot tertimbang petik merah' },
  { variable: 'avg_moisture_pct', type: 'numeric', unit: '%', description: 'Rata-rata kadar air hasil panen' },
  { variable: 'avg_defect_pct', type: 'numeric', unit: '%', description: 'Rata-rata persentase cacat biji' },
  { variable: 'post_harvest_batches', type: 'integer', unit: 'batch', description: 'Jumlah batch log pasca-panen' },
  { variable: 'avg_drying_shrink_pct', type: 'numeric', unit: '%', description: 'Rata-rata susut pengeringan basah ke HS' },
  { variable: 'avg_storage_shrink_pct', type: 'numeric', unit: '%', description: 'Rata-rata susut simpan gudang green bean' },
  { variable: 'total_income_idr', type: 'numeric', unit: 'IDR', description: 'Total pemasukan kas blok' },
  { variable: 'total_expense_idr', type: 'numeric', unit: 'IDR', description: 'Total pengeluaran kas blok' },
  { variable: 'net_profit_idr', type: 'numeric', unit: 'IDR', description: 'Laba bersih (pemasukan - pengeluaran)' },
  { variable: 'hpp_idr_per_kg_gb', type: 'numeric', unit: 'IDR/kg', description: 'HPP per kg green bean (pengeluaran / kg GB)' },
  { variable: 'opt_event_count', type: 'integer', unit: 'kejadian', description: 'Jumlah temuan OPT tercatat' },
  { variable: 'opt_affected_trees', type: 'integer', unit: 'pohon', description: 'Total pohon terdampak OPT (akumulasi)' },
  { variable: 'opt_incidence_pct', type: 'numeric', unit: '%', description: 'Insiden OPT = (pohon terdampak / populasi) × 100' },
  { variable: 'opt_high_severity_count', type: 'integer', unit: 'kejadian', description: 'Jumlah kasus OPT keparahan tinggi' },
  { variable: 'deficiency_event_count', type: 'integer', unit: 'kejadian', description: 'Jumlah temuan defisiensi hara' },
];

function yearOf(dateStr?: string): number | null {
  if (!dateStr || dateStr.length < 4) return null;
  const y = Number(dateStr.slice(0, 4));
  return Number.isInteger(y) && y >= 2000 && y <= 2100 ? y : null;
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function avgOf(nums: number[]): number | null {
  if (nums.length === 0) return null;
  return round2(nums.reduce((s, x) => s + x, 0) / nums.length);
}

export function buildResearchDatasetRows(params: {
  blocks: CoffeeBlock[];
  fertilizationsByBlock: Record<string, FertilizationLog[]>;
  harvestsByBlock: Record<string, HarvestLog[]>;
  cashbookByBlock: Record<string, CashbookEntry[]>;
  fieldLogsByBlock: Record<string, FieldLog[]>;
  postHarvestLogsByBlock?: Record<string, PostHarvestLog[]>;
  yearFilter?: number | 'all';
}): ResearchDatasetRow[] {
  const rows: ResearchDatasetRow[] = [];
  const phMap = params.postHarvestLogsByBlock || {};

  for (const block of params.blocks) {
    const ferts = params.fertilizationsByBlock[block.id] || [];
    const harvs = params.harvestsByBlock[block.id] || [];
    const cash = params.cashbookByBlock[block.id] || [];
    const flogs = params.fieldLogsByBlock[block.id] || [];
    const phLogs = phMap[block.id] || [];

    const yearsSet = new Set<number>();
    if (params.yearFilter && params.yearFilter !== 'all') {
      yearsSet.add(params.yearFilter);
    } else {
      for (const f of ferts) {
        const y = yearOf(f.date);
        if (y) yearsSet.add(y);
      }
      for (const h of harvs) {
        const y = yearOf(h.date);
        if (y) yearsSet.add(y);
      }
      for (const c of cash) {
        const y = yearOf(c.date);
        if (y) yearsSet.add(y);
      }
      for (const l of flogs) {
        const y = yearOf(l.date);
        if (y) yearsSet.add(y);
      }
      for (const p of phLogs) {
        const y = yearOf(p.startDate);
        if (y) yearsSet.add(y);
      }
      if (yearsSet.size === 0) {
        yearsSet.add(new Date().getFullYear());
      }
    }

    const sortedYears = Array.from(yearsSet).sort((a, b) => a - b);

    for (const yr of sortedYears) {
      const fYr = ferts.filter((x) => yearOf(x.date) === yr);
      const hYr = harvs.filter((x) => yearOf(x.date) === yr);
      const cYr = cash.filter((x) => yearOf(x.date) === yr);
      const lYr = flogs.filter((x) => yearOf(x.date) === yr);
      const pYr = phLogs.filter((x) => yearOf(x.startDate) === yr);

      // Nutrient totals (elemental kg) using canonical KIOSK_PRODUCTS grades
      let nKg = 0;
      let p2o5Kg = 0;
      let k2oKg = 0;
      let mgoKg = 0;
      let b2o3Kg = 0;
      let komposKg = 0;
      let fertCostIdr = 0;

      for (const log of fYr) {
        fertCostIdr += log.totalCostIdr || 0;
        const key = inferKioskKeyFromFertilizerName(log.fertilizerType);
        const spec = key ? KIOSK_PRODUCTS.find((p) => p.key === key) : undefined;
        if (key === 'kompos') {
          komposKg += log.totalKg;
        }
        if (spec) {
          nKg += (log.totalKg * spec.nPct) / 100;
          p2o5Kg += (log.totalKg * spec.p2o5Pct) / 100;
          k2oKg += (log.totalKg * spec.k2oPct) / 100;
          mgoKg += (log.totalKg * spec.mgoPct) / 100;
          b2o3Kg += (log.totalKg * spec.b2o3Pct) / 100;
        }
      }

      // Harvest aggregates
      const totalCherryKg = round2(hYr.reduce((s, h) => s + h.cherryKg, 0));
      const totalGreenBeanKg = round2(hYr.reduce((s, h) => s + h.greenBeanKg, 0));
      const yieldGbPerHa = block.areaHa > 0 ? round2(totalGreenBeanKg / block.areaHa) : 0;
      const avgRedCherryPct =
        totalCherryKg > 0
          ? round2(hYr.reduce((s, h) => s + h.redCherryPercent * h.cherryKg, 0) / totalCherryKg)
          : 0;
      const moistureValues = hYr
        .map((h) => h.moisturePercent)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
      const defectValues = hYr
        .map((h) => h.defectPercent)
        .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

      // Post-harvest shrink averages
      const dryingShrinks: number[] = [];
      const storageShrinks: number[] = [];
      for (const ph of pYr) {
        const analysis = analyzePostHarvestBatch(ph);
        if (analysis.dryingShrinkPercent !== null) dryingShrinks.push(analysis.dryingShrinkPercent);
        if (analysis.storageShrinkPercent !== null) storageShrinks.push(analysis.storageShrinkPercent);
      }

      // Finance aggregates
      const totalIncomeIdr = Math.round(
        cYr.filter((c) => c.type === 'income').reduce((s, c) => s + c.amountIdr, 0)
      );
      const totalExpenseIdr = Math.round(
        cYr.filter((c) => c.type === 'expense').reduce((s, c) => s + c.amountIdr, 0)
      );
      const netProfitIdr = totalIncomeIdr - totalExpenseIdr;
      const hppPerKg = totalGreenBeanKg > 0 ? Math.round(totalExpenseIdr / totalGreenBeanKg) : 0;

      // OPT & deficiency aggregates
      const optLogs = lYr.filter((l) => l.category === 'opt');
      const defLogs = lYr.filter((l) => l.category === 'deficiency');
      const optAffectedTrees = optLogs.reduce((s, l) => s + (l.affectedTreesCount ?? 0), 0);
      const optIncidencePct =
        block.treeCount > 0 ? round2((optAffectedTrees / block.treeCount) * 100) : 0;
      const optHighSeverityCount = optLogs.filter((l) => l.severity === 'high').length;

      rows.push({
        block_id: block.id,
        block_name: block.blockName,
        farmer_name: block.farmerName,
        village_name: block.villageName || '',
        farmer_group: block.farmerGroup || '',
        season_year: yr,
        species: block.species,
        cultivar_id: block.cultivarId,
        treatment_program: block.treatmentProgram,
        area_ha: block.areaHa,
        tree_count: block.treeCount,
        elevation_mdpl: block.elevationMdpl,
        plant_year: block.plantYear,
        soil_type: block.soilType,
        soil_ph: typeof block.soilPh === 'number' ? block.soilPh : null,
        topography: block.topography,
        shade_percent: typeof block.shadePercent === 'number' ? block.shadePercent : null,
        weather_regime: block.weatherRegime,
        fert_event_count: fYr.length,
        fert_n_kg: round2(nKg),
        fert_p2o5_kg: round2(p2o5Kg),
        fert_k2o_kg: round2(k2oKg),
        fert_mgo_kg: round2(mgoKg),
        fert_b2o3_kg: round2(b2o3Kg),
        fert_kompos_kg: round2(komposKg),
        fert_cost_idr: Math.round(fertCostIdr),
        harvest_event_count: hYr.length,
        total_cherry_kg: totalCherryKg,
        total_green_bean_kg: totalGreenBeanKg,
        yield_gb_kg_per_ha: yieldGbPerHa,
        avg_red_cherry_pct: avgRedCherryPct,
        avg_moisture_pct: avgOf(moistureValues),
        avg_defect_pct: avgOf(defectValues),
        post_harvest_batches: pYr.length,
        avg_drying_shrink_pct: avgOf(dryingShrinks),
        avg_storage_shrink_pct: avgOf(storageShrinks),
        total_income_idr: totalIncomeIdr,
        total_expense_idr: totalExpenseIdr,
        net_profit_idr: netProfitIdr,
        hpp_idr_per_kg_gb: hppPerKg,
        opt_event_count: optLogs.length,
        opt_affected_trees: optAffectedTrees,
        opt_incidence_pct: optIncidencePct,
        opt_high_severity_count: optHighSeverityCount,
        deficiency_event_count: defLogs.length,
      });
    }
  }

  return rows.sort(
    (a, b) => a.season_year - b.season_year || a.block_name.localeCompare(b.block_name)
  );
}

export function buildResearchDatasetXlsxSheets(rows: ResearchDatasetRow[]): XlsxSheetSpec[] {
  return [
    {
      name: 'Dataset',
      headers: [...RESEARCH_DATASET_HEADERS],
      rows: rows.map((r) => RESEARCH_DATASET_HEADERS.map((col) => r[col])),
    },
    {
      name: 'Kamus Variabel',
      headers: ['variable', 'type', 'unit', 'description'],
      rows: RESEARCH_DATASET_CODEBOOK.map((c) => [c.variable, c.type, c.unit, c.description]),
    },
  ];
}

/**
 * Generates UTF-8 CSV with snake_case headers and dot decimals ready for direct import
 * into SPSS, R (read.csv), or Python (pandas.read_csv).
 */
export function buildResearchDatasetCsv(rows: ResearchDatasetRow[]): string {
  const lines: string[] = [RESEARCH_DATASET_HEADERS.map((h) => escapeCsvCell(h)).join(',')];
  for (const r of rows) {
    const cells = RESEARCH_DATASET_HEADERS.map((col) => {
      const val = r[col];
      if (val === null || val === undefined) return '';
      if (typeof val === 'number') return Number.isFinite(val) ? String(val) : '';
      return escapeCsvCell(val);
    });
    lines.push(cells.join(','));
  }
  return '\uFEFF' + lines.join('\n');
}
