import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  Expand,
  FileSpreadsheet,
  Grid3X3,
  Leaf,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Save,
  Search,
  Settings2,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import coffeeCherryMacroImg from '../assets/images/coffee_cherry_macro_1797351341407.jpg';
import {
  COFFEE_DEFICIENCIES,
  COFFEE_OPTS,
  FARMING_MEASURES_GUIDE,
  calculateEvidenceGate,
  calculateSprayTankMix,
  formatPracticalTankMeasure,
  type AgroChemicalProductOption,
} from '../domain/coffeeDoctorEngine';
import { formatShortDate, todayIsoDate } from '../utils/formatters';
import { prepareSymptomImageForUpload } from '../utils/imageUpload';
import { sanitizeDecimalDraft, parseFlexibleDecimal } from '../utils/numberInput';
import { safeFetchJson } from '../utils/safeFetchJson';
import { buildFieldLogXlsxSheet, downloadXlsxWorkbook, sanitizeFilenamePart } from '../utils/xlsxExport';
import {
  AtlasAiScreeningCard,
  AtlasChecklistTile,
  AtlasEvidenceMeter,
  AtlasHaraCardDeck,
  AtlasOptCardDeck,
  AtlasSpecimenHero,
} from '../components/AtlasDoctorDeck';
import {
  RoasteryChecklistRow,
  RoasteryEvidenceDial,
  RoasteryHaraSwatchStrip,
  RoasteryOptSpineStage,
  RoasteryPhotoNoteCard,
  RoasteryRoastCurveRuler,
  toRomanIndex,
} from '../components/RoasteryDoctorJournal';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { SelectWithManual } from '../components/SelectWithManual';
import type { ThemeStyleId } from '../domain/themeEngine';
import type {
  CoffeeBlock,
  DetailMode,
  FieldLog,
  HotspotTree,
} from '../types/coffee';

interface DokterKopiViewProps {
  block: CoffeeBlock;
  ownerUid: string;
  isDemoMode?: boolean;
  getAuthIdToken?: () => Promise<string | null>;
  detailMode: DetailMode;
  fieldLogs: FieldLog[];
  hotspots: HotspotTree[];
  onSaveFieldLog: (log: FieldLog, isNew: boolean) => Promise<void>;
  onDeleteFieldLog?: (logId: string) => Promise<void>;
  onSaveHotspot: (tree: HotspotTree, isNew: boolean) => Promise<void>;
  onDeleteHotspot?: (treeId: string) => Promise<void>;
  onUpdateBlock: (updated: CoffeeBlock) => Promise<void>;
  onOpenNewBlockModal: () => void;
  themeStyle?: ThemeStyleId;
}

type SubView = 'hara' | 'opt' | 'hotspot';

const HOTSPOT_OPT_CHOICES = [
  'PBKo (Hypothenemus)',
  'Karat Daun (Hemileia)',
  'Bercak Cercospora',
  'Jamur Upas',
  'Nematoda Akar',
  'Kutu Hijau / Putih',
];

const clampGridDim = (v: number | undefined, fallback: number): number => {
  const n = Math.round(Number(v) || fallback);
  return Math.max(4, Math.min(100, n));
};

const HOTSPOT_ROWS_PER_PAGE = 16;
const HOTSPOT_COLS_PER_PAGE = 12;

export const DokterKopiView: React.FC<DokterKopiViewProps> = ({
  block,
  ownerUid,
  isDemoMode = false,
  getAuthIdToken,
  detailMode,
  fieldLogs,
  hotspots,
  onSaveFieldLog,
  onDeleteFieldLog,
  onSaveHotspot,
  onDeleteHotspot,
  onUpdateBlock,
  onOpenNewBlockModal,
  themeStyle = 'emerald',
}) => {
  const isAtlas = themeStyle === 'atlas';
  const isRoastery = themeStyle === 'roastery';
  const [subView, setSubView] = useState<SubView>('opt');

  const [selectedDefId, setSelectedDefId] = useState(COFFEE_DEFICIENCIES[0].id);
  const [defCheckedIds, setDefCheckedIds] = useState<string[]>([]);
  const [zoneFilterDef, setZoneFilterDef] = useState<'all' | 'daun_tua' | 'daun_muda' | 'pucuk_ranting'>('all');

  const [selectedOptId, setSelectedOptId] = useState(COFFEE_OPTS[0].id);
  const [optCheckedIds, setOptCheckedIds] = useState<string[]>([]);
  const [optFilter, setOptFilter] = useState<'all' | 'hama' | 'penyakit'>('all');
  const [tankSize, setTankSize] = useState<number>(16);
  const [customTankMode, setCustomTankMode] = useState(false);
  const [customTankDraft, setCustomTankDraft] = useState('16');
  const [isOptChemOpen, setIsOptChemOpen] = useState(false);
  const [isDefChemOpen, setIsDefChemOpen] = useState(false);
  const [affectedTreesInput, setAffectedTreesInput] = useState('12');
  const [optNotesInput, setOptNotesInput] = useState('');
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [showAllFieldLogs, setShowAllFieldLogs] = useState(false);
  const [fieldLogStatusFilter, setFieldLogStatusFilter] = useState<'all' | 'active' | 'resolved'>('all');
  const [fieldLogSearch, setFieldLogSearch] = useState('');
  const [expandedFieldLogId, setExpandedFieldLogId] = useState<string | null>(null);
  const [pendingDeleteItem, setPendingDeleteItem] = useState<{
    kind: 'hotspot' | 'fieldLog';
    id: string;
    title: string;
    description: string;
  } | null>(null);
  const [deletingItem, setDeletingItem] = useState(false);

  const selectPanel = (target: SubView) => {
    setSubView(target);
  };

  // Image Lightbox state
  const [lightboxImage, setLightboxImage] = useState<{ url: string; title: string; caption: string } | null>(null);

  // Photo AI Screening
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiPreviewUrl, setAiPreviewUrl] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    suspectedCategory: string;
    targetId: string;
    suspectedName: string;
    confidenceLabel: string;
    visualObservations: string[];
    immediateFieldSteps: string[];
  } | null>(null);
  const [macroImgError, setMacroImgError] = useState(false);

  // Hotspot Grid & Editor State
  const gridRows = clampGridDim(block.hotspotRows, 8);
  const gridCols = clampGridDim(block.hotspotCols, 10);
  const [rowPage, setRowPage] = useState(0);
  const [colPage, setColPage] = useState(0);
  const [showGridSizeEditor, setShowGridSizeEditor] = useState(false);
  const [editRowsInput, setEditRowsInput] = useState(String(gridRows));
  const [editColsInput, setEditColsInput] = useState(String(gridCols));
  const [savingGridSize, setSavingGridSize] = useState(false);
  const [quickTapMode, setQuickTapMode] = useState(false);

  const [hotspotOptType, setHotspotOptType] = useState(HOTSPOT_OPT_CHOICES[0]);
  const [hotspotSeverity, setHotspotSeverity] = useState<'low' | 'medium' | 'high'>('medium');
  const [selectedCell, setSelectedCell] = useState<{ row: number; tree: number } | null>(null);
  const cellEditorRef = useRef<HTMLFormElement | null>(null);
  const [optimisticHotspots, setOptimisticHotspots] = useState<Record<string, HotspotTree | null>>({});
  const pendingQuickKeysRef = useRef<Set<string>>(new Set());

  // Detailed Cell Editor draft
  const [cellOptType, setCellOptType] = useState(HOTSPOT_OPT_CHOICES[0]);
  const [cellStatus, setCellStatus] = useState<HotspotTree['status']>('active');
  const [cellSeverity, setCellSeverity] = useState<HotspotTree['severity']>('medium');
  const [cellNotes, setCellNotes] = useState('');
  const [savingCell, setSavingCell] = useState(false);

  useEffect(() => {
    setEditRowsInput(String(clampGridDim(block.hotspotRows, 8)));
    setEditColsInput(String(clampGridDim(block.hotspotCols, 10)));
    setRowPage(0);
    setColPage(0);
    setSelectedCell(null);
    setOptimisticHotspots({});
  }, [block.id, block.hotspotRows, block.hotspotCols]);

  const effectiveHotspots = useMemo(() => {
    const byKey = new Map<string, HotspotTree>();
    for (const h of hotspots) {
      byKey.set(`${h.rowIndex}_${h.treeIndex}`, h);
    }
    for (const [k, val] of Object.entries(optimisticHotspots)) {
      if (val === null) {
        byKey.delete(k);
      } else {
        byKey.set(k, val);
      }
    }
    return Array.from(byKey.values());
  }, [hotspots, optimisticHotspots]);

  const findEffectiveHotspot = (rowIndex: number, treeIndex: number): HotspotTree | undefined => {
    const key = `${rowIndex}_${treeIndex}`;
    if (Object.prototype.hasOwnProperty.call(optimisticHotspots, key)) {
      return optimisticHotspots[key] || undefined;
    }
    return hotspots.find((h) => h.rowIndex === rowIndex && h.treeIndex === treeIndex);
  };

  useEffect(() => {
    if (!lightboxImage) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxImage(null);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [lightboxImage]);

  const filteredDefs =
    zoneFilterDef === 'all'
      ? COFFEE_DEFICIENCIES
      : COFFEE_DEFICIENCIES.filter((d) => d.zone === zoneFilterDef);
  const activeDef = COFFEE_DEFICIENCIES.find((d) => d.id === selectedDefId) || COFFEE_DEFICIENCIES[0];
  const defGate = calculateEvidenceGate(activeDef.diagnosticChecklist, defCheckedIds);

  const filteredOpts =
    optFilter === 'all' ? COFFEE_OPTS : COFFEE_OPTS.filter((o) => o.category === optFilter);
  const activeOpt = COFFEE_OPTS.find((o) => o.id === selectedOptId) || COFFEE_OPTS[0];
  const optGate = calculateEvidenceGate(activeOpt.evidenceChecklist, optCheckedIds);

  const toggleCheck = (list: string[], setList: (v: string[]) => void, id: string) => {
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);
  };

  const handleClearPhotoScreening = () => {
    if (aiLoading) return;
    setAiPreviewUrl(null);
    setAiResult(null);
    setAiError(null);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file || aiLoading) return;

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      inputEl.value = '';
      setAiError(
        'Skrining foto AI memerlukan koneksi internet. Saat offline di kebun, gunakan checklist validasi gejala di bawah.',
      );
      return;
    }

    if (isDemoMode || !getAuthIdToken) {
      inputEl.value = '';
      setAiError(
        'Skrining foto AI hanya tersedia untuk akun Google yang sudah masuk & disetujui. Pada Mode Pratinjau, gunakan checklist validasi gejala di bawah.',
      );
      return;
    }

    setAiLoading(true);
    setAiError(null);
    setAiResult(null);

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 32_000);

    try {
      const idToken = await getAuthIdToken();
      if (!idToken) {
        throw new Error(
          'Sesi login Google belum siap atau kedaluwarsa. Muat ulang halaman lalu coba unggah foto kembali.',
        );
      }

      const prepared = await prepareSymptomImageForUpload(file);
      setAiPreviewUrl(prepared.previewDataUrl);

      const res = await safeFetchJson<{
        analysis?: {
          suspectedCategory: string;
          targetId: string;
          suspectedName: string;
          confidenceLabel: string;
          visualObservations: string[];
          immediateFieldSteps: string[];
        };
        error?: string;
      }>('/api/coffee-doctor/analyze-photo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          imageBase64: prepared.base64,
          mimeType: prepared.mimeType,
          notes: optNotesInput,
          species: block.species,
        }),
      });
      if (!res.ok || !res.data?.analysis) {
        throw new Error(res.errorMessage || res.data?.error || 'Gagal menganalisis foto gejala kopi.');
      }
      setAiResult(res.data.analysis);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setAiError('Waktu analisis foto AI habis. Periksa sinyal internet lalu coba unggah ulang foto.');
      } else {
        setAiError(err instanceof Error ? err.message : 'Layanan foto AI tidak tersedia.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      inputEl.value = '';
      setAiLoading(false);
    }
  };

  const handleSaveDiagnosisLog = async (category: 'deficiency' | 'opt') => {
    setDiagError(null);
    const isOpt = category === 'opt';
    const target = isOpt ? activeOpt : activeDef;
    const gate = isOpt ? optGate : defGate;
    const recheckDays = isOpt ? activeOpt.recheckDays : 14;
    const recheckDate = todayIsoDate(new Date(Date.now() + recheckDays * 86400000));
    const cleanNotes = optNotesInput.trim().slice(0, 1000);
    const rawAction = isOpt
      ? gate.unlockedChemicalPht
        ? `${activeOpt.conservativePhtActions[0]} + PHT Terarah`
        : activeOpt.conservativePhtActions[0]
      : activeDef.soilCorrectionDose;

    const log: FieldLog = {
      id: `flog_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      ownerUid,
      blockId: block.id,
      date: todayIsoDate(),
      category,
      targetId: target.id,
      targetName: (isOpt ? activeOpt.name : activeDef.title).slice(0, 120),
      evidenceScore: gate.score,
      gateTier: gate.gateTier.slice(0, 60),
      severity: gate.score >= 75 ? 'high' : gate.score >= 45 ? 'medium' : 'low',
      affectedTreesCount: Math.max(1, Math.min(100000, Math.round(Number(affectedTreesInput) || 1))),
      actionTaken: rawAction.slice(0, 500),
      recheckDate,
      status: 'monitoring',
      ...(cleanNotes ? { notes: cleanNotes } : {}),
    };

    try {
      await onSaveFieldLog(log, true);
      setSavedNotice(`Laporan ${log.targetName} (Skor Bukti ${gate.score}%) tersimpan ke Riwayat Field Log.`);
      setTimeout(() => setSavedNotice(null), 3500);
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'Gagal menyimpan laporan Field Log.');
    }
  };

  const handleToggleFieldLogStatus = async (log: FieldLog) => {
    setDiagError(null);
    const nextStatus: FieldLog['status'] =
      log.status === 'active' ? 'monitoring' : log.status === 'monitoring' ? 'resolved' : 'active';
    try {
      await onSaveFieldLog({ ...log, status: nextStatus }, false);
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'Gagal memperbarui status Field Log.');
    }
  };

  const syncCellEditorDraft = (rowIndex: number, treeIndex: number) => {
    const existing = findEffectiveHotspot(rowIndex, treeIndex);
    if (existing) {
      setCellOptType(existing.optType);
      setCellStatus(existing.status);
      setCellSeverity(existing.severity);
      setCellNotes(existing.notes || '');
    } else {
      setCellOptType(hotspotOptType);
      setCellStatus('active');
      setCellSeverity(hotspotSeverity);
      setCellNotes(`Sensus Baris ${rowIndex} Pokok ${treeIndex}`);
    }
  };

  const handleCellClick = async (rowIndex: number, treeIndex: number) => {
    setDiagError(null);
    const key = `${rowIndex}_${treeIndex}`;

    if (!quickTapMode) {
      setSelectedCell({ row: rowIndex, tree: treeIndex });
      syncCellEditorDraft(rowIndex, treeIndex);
      setTimeout(() => {
        cellEditorRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 60);
      return;
    }

    if (pendingQuickKeysRef.current.has(key)) return;
    pendingQuickKeysRef.current.add(key);

    const existing = findEffectiveHotspot(rowIndex, treeIndex);
    try {
      if (!existing) {
        const newTree: HotspotTree = {
          id: `hs_${rowIndex}_${treeIndex}_${Date.now()}`,
          ownerUid,
          blockId: block.id,
          rowIndex,
          treeIndex,
          optType: hotspotOptType.slice(0, 60),
          status: 'active',
          severity: hotspotSeverity,
          notes: `Sensus Baris ${rowIndex} Pokok ${treeIndex}`.slice(0, 300),
        };
        setOptimisticHotspots((prev) => ({ ...prev, [key]: newTree }));
        await onSaveHotspot(newTree, true);
        setSavedNotice(`B${rowIndex}·P${treeIndex} ditandai Aktif Menular (Merah).`);
      } else if (existing.status === 'active') {
        const updated: HotspotTree = { ...existing, status: 'handling' };
        setOptimisticHotspots((prev) => ({ ...prev, [key]: updated }));
        await onSaveHotspot(updated, false);
        setSavedNotice(`B${rowIndex}·P${treeIndex} diputar ke Dalam Penanganan (Kuning).`);
      } else if (existing.status === 'handling') {
        const updated: HotspotTree = { ...existing, status: 'resolved' };
        setOptimisticHotspots((prev) => ({ ...prev, [key]: updated }));
        await onSaveHotspot(updated, false);
        setSavedNotice(`B${rowIndex}·P${treeIndex} diputar ke Terkendali (Hijau).`);
      } else if (onDeleteHotspot) {
        setOptimisticHotspots((prev) => ({ ...prev, [key]: null }));
        await onDeleteHotspot(existing.id);
        setSavedNotice(`B${rowIndex}·P${treeIndex} dikembalikan ke status Sehat.`);
      } else {
        const updated: HotspotTree = { ...existing, status: 'active' };
        setOptimisticHotspots((prev) => ({ ...prev, [key]: updated }));
        await onSaveHotspot(updated, false);
        setSavedNotice(`B${rowIndex}·P${treeIndex} diputar ke Aktif Menular (Merah).`);
      }
      setOptimisticHotspots((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
    } catch (err) {
      setOptimisticHotspots((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setDiagError(err instanceof Error ? err.message : 'Gagal memperbarui titik hotspot pohon.');
    } finally {
      pendingQuickKeysRef.current.delete(key);
    }
  };

  const handleSaveSelectedCell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCell) return;
    setDiagError(null);
    setSavingCell(true);
    const key = `${selectedCell.row}_${selectedCell.tree}`;
    const existing = findEffectiveHotspot(selectedCell.row, selectedCell.tree);
    const cleanOpt = (cellOptType.trim() || hotspotOptType.trim() || HOTSPOT_OPT_CHOICES[0]).slice(0, 60);
    const cleanNotes = cellNotes.trim().slice(0, 300);

    try {
      if (existing) {
        const updated: HotspotTree = {
          ...existing,
          optType: cleanOpt,
          status: cellStatus,
          severity: cellSeverity,
          notes: cleanNotes,
        };
        setOptimisticHotspots((prev) => ({ ...prev, [key]: updated }));
        await onSaveHotspot(updated, false);
        setSavedNotice(`Titik Baris ${selectedCell.row} · Pokok ${selectedCell.tree} diperbarui.`);
      } else {
        const created: HotspotTree = {
          id: `hs_${selectedCell.row}_${selectedCell.tree}_${Date.now()}`,
          ownerUid,
          blockId: block.id,
          rowIndex: selectedCell.row,
          treeIndex: selectedCell.tree,
          optType: cleanOpt,
          status: cellStatus,
          severity: cellSeverity,
          ...(cleanNotes ? { notes: cleanNotes } : {}),
        };
        setOptimisticHotspots((prev) => ({ ...prev, [key]: created }));
        await onSaveHotspot(created, true);
        setSavedNotice(`Titik Baris ${selectedCell.row} · Pokok ${selectedCell.tree} ditandai ke peta hotspot.`);
      }
      setOptimisticHotspots((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setTimeout(() => setSavedNotice(null), 3000);
    } catch (err) {
      setOptimisticHotspots((prev) => {
        const copy = { ...prev };
        delete copy[key];
        return copy;
      });
      setDiagError(err instanceof Error ? err.message : 'Gagal menyimpan titik hotspot.');
    } finally {
      setSavingCell(false);
    }
  };

  const handleSaveGridDimensions = async (e: React.FormEvent) => {
    e.preventDefault();
    setDiagError(null);
    const rows = clampGridDim(Number(editRowsInput), gridRows);
    const cols = clampGridDim(Number(editColsInput), gridCols);
    setSavingGridSize(true);
    try {
      await onUpdateBlock({
        ...block,
        hotspotRows: rows,
        hotspotCols: cols,
      });
      setEditRowsInput(String(rows));
      setEditColsInput(String(cols));
      setRowPage(0);
      setColPage(0);
      setShowGridSizeEditor(false);
      setSavedNotice(`Ukuran peta hotspot ${block.blockName} diperbarui menjadi ${rows} baris × ${cols} pokok.`);
      setTimeout(() => setSavedNotice(null), 3000);
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'Gagal memperbarui ukuran peta hotspot.');
    } finally {
      setSavingGridSize(false);
    }
  };

  const renderChemicalProductCard = (prod: AgroChemicalProductOption) => {
    const mix = calculateSprayTankMix(tankSize, prod.dosePerLiter, prod.unit);
    const dynamicPracticalTank = formatPracticalTankMeasure(
      tankSize,
      prod.dosePerLiter,
      prod.unit,
      prod.formulationType
    );

    return (
      <div
        key={prod.name}
        className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-xs space-y-2"
      >
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-bold text-slate-900 dark:text-white">{prod.name}</p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Bahan aktif: {prod.activeIngredient} · {prod.applicationMethod}
            </p>
          </div>
          <span className="font-mono tabular-nums font-bold text-[#1B4332] dark:text-emerald-300 shrink-0">
            {mix.dosePerTank} {mix.unit} / {tankSize}L
          </span>
        </div>

        {/* Brand Substitutes */}
        <div className="px-2.5 py-2 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
          <p className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
            Opsi Merek Pengganti (Jika Tidak Tersedia di Kios):
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
            {prod.substitutes.join(' · ')}
          </p>
        </div>

        {/* Practical Measurements (sdm, sdt, tutup botol) */}
        <div className="px-2.5 py-2 rounded-lg bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 space-y-1">
          <p className="text-[11px] font-bold text-[#1B4332] dark:text-emerald-300">
            Takaran Praktis Lapangan (Sendok &amp; Tutup Botol):
          </p>
          <p className="text-[11px] text-slate-800 dark:text-slate-100">
            • <strong>Per 1 Liter Air:</strong> {prod.householdMeasurePerLiter}
          </p>
          <p className="text-[11px] text-slate-800 dark:text-slate-100">
            • <strong>Per Tangki {tankSize} Liter:</strong> {dynamicPracticalTank} ({mix.dosePerTank} {mix.unit}, ±{mix.estimatedTanksPerHa} tangki/ha)
          </p>
        </div>

        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Interval aplikasi {prod.intervalDays} hari · Maks {prod.maxApplicationsPerSeason}×/musim
        </p>
        <p className="text-[11px] text-amber-700 dark:text-amber-300">{prod.safetyNote}</p>
      </div>
    );
  };

  const selectedCellHotspot = selectedCell
    ? findEffectiveHotspot(selectedCell.row, selectedCell.tree) || null
    : null;
  const totalRowPages = Math.max(1, Math.ceil(gridRows / HOTSPOT_ROWS_PER_PAGE));
  const totalColPages = Math.max(1, Math.ceil(gridCols / HOTSPOT_COLS_PER_PAGE));
  const activeRowPage = Math.min(rowPage, totalRowPages - 1);
  const activeColPage = Math.min(colPage, totalColPages - 1);
  const visibleRowStart = activeRowPage * HOTSPOT_ROWS_PER_PAGE + 1;
  const visibleRowEnd = Math.min(gridRows, visibleRowStart + HOTSPOT_ROWS_PER_PAGE - 1);
  const visibleColStart = activeColPage * HOTSPOT_COLS_PER_PAGE + 1;
  const visibleColEnd = Math.min(gridCols, visibleColStart + HOTSPOT_COLS_PER_PAGE - 1);
  const visibleColsCount = Math.max(1, visibleColEnd - visibleColStart + 1);
  const sortedFieldLogs = [...fieldLogs]
    .filter((log) => {
      if (fieldLogStatusFilter === 'active') return log.status !== 'resolved';
      if (fieldLogStatusFilter === 'resolved') return log.status === 'resolved';
      return true;
    })
    .filter((log) => {
      const q = fieldLogSearch.trim().toLowerCase();
      if (!q) return true;
      return `${log.targetName} ${log.actionTaken || ''} ${log.notes || ''}`.toLowerCase().includes(q);
    })
    .sort((a, b) => b.date.localeCompare(a.date));
  const displayedFieldLogs = showAllFieldLogs ? sortedFieldLogs : sortedFieldLogs.slice(0, 6);

  const handleExportFieldLogXlsx = () => {
    const sheet = buildFieldLogXlsxSheet(block.blockName, sortedFieldLogs);
    downloadXlsxWorkbook(`field_log_${sanitizeFilenamePart(block.blockName)}.xlsx`, [sheet]);
  };

  const handleConfirmDeleteItem = async () => {
    if (!pendingDeleteItem) return;
    setDeletingItem(true);
    try {
      if (pendingDeleteItem.kind === 'hotspot' && onDeleteHotspot) {
        await onDeleteHotspot(pendingDeleteItem.id);
        setSelectedCell(null);
      } else if (pendingDeleteItem.kind === 'fieldLog' && onDeleteFieldLog) {
        await onDeleteFieldLog(pendingDeleteItem.id);
      }
      setPendingDeleteItem(null);
    } finally {
      setDeletingItem(false);
    }
  };

  return (
    <div className="space-y-4 min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            Dokter Kopi — Klinik Skrining Hara &amp; PHT Lapangan
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pilih tab Hama/OPT, Defisiensi Hara, atau Peta Hotspot · Merek substitusi &amp; takaran sdm/sdt/tutup botol
          </p>
        </div>
        <div className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
          <div role="tablist" aria-label="Fitur Dokter Kopi" className="grid grid-cols-3 sm:inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 w-full sm:w-auto">
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'opt'}
              onClick={() => selectPanel('opt')}
              className={`min-h-[36px] px-2 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                subView === 'opt'
                  ? 'bg-[#1B4332] text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700'
              }`}
            >
              <Bug className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Hama/OPT</span>
              <span className="hidden sm:inline">Hama &amp; Penyakit</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'hara'}
              onClick={() => selectPanel('hara')}
              className={`min-h-[36px] px-2 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                subView === 'hara'
                  ? 'bg-[#1B4332] text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700'
              }`}
            >
              <Leaf className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Hara</span>
              <span className="hidden sm:inline">Defisiensi Hara</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={subView === 'hotspot'}
              onClick={() => selectPanel('hotspot')}
              className={`min-h-[36px] px-2 sm:px-3 py-1 rounded-lg text-[11px] sm:text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                subView === 'hotspot'
                  ? 'bg-[#1B4332] text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-white/70 dark:hover:bg-slate-700'
              }`}
            >
              <Grid3X3 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="sm:hidden">Hotspot ({effectiveHotspots.length})</span>
              <span className="hidden sm:inline">Peta Hotspot ({effectiveHotspots.length})</span>
            </button>
          </div>
        </div>
      </div>

      {diagError && (
        <div role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300">
          {diagError}
        </div>
      )}

      {savedNotice && (
        <div role="status" className="p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-xs font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">
          {savedNotice}
        </div>
      )}

      {/* Vertical-only Switchable Modules (Horizontal swipe between features disabled) */}
      <div className="space-y-4">
        {/* PANEL 1: HAMA & PENYAKIT (OPT) */}
        {subView === 'opt' && isAtlas && (
          <div className="space-y-4">
            <AtlasOptCardDeck
              opts={filteredOpts}
              activeOpt={activeOpt}
              optFilter={optFilter}
              onFilterChange={(f) => {
                setOptFilter(f);
                const nextList = f === 'all' ? COFFEE_OPTS : COFFEE_OPTS.filter((o) => o.category === f);
                if (nextList.length > 0 && !nextList.some((o) => o.id === selectedOptId)) {
                  setSelectedOptId(nextList[0].id);
                  setOptCheckedIds([]);
                }
              }}
              onSelectOpt={(id) => {
                setSelectedOptId(id);
                setOptCheckedIds([]);
              }}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
              {/* Left bento column: Hero specimen photo + AI screening */}
              <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-16">
                <AtlasSpecimenHero
                  imageUrl={activeOpt.imageUrl}
                  imageCaption={activeOpt.imageCaption}
                  kicker={`${activeOpt.category === 'hama' ? 'Hama' : 'Penyakit'} · ${activeOpt.zoneLabel} · Risiko ${activeOpt.severityPotential}`}
                  title={activeOpt.name}
                  subtitle={activeOpt.latinName}
                  onExpand={() =>
                    setLightboxImage({
                      url: activeOpt.imageUrl,
                      title: `${activeOpt.name} (${activeOpt.latinName})`,
                      caption: activeOpt.imageCaption,
                    })
                  }
                />

                <div className="rounded-lg border border-slate-300/80 dark:border-[#1E3440] bg-white dark:bg-[#0F1E26] p-3.5 space-y-2">
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {activeOpt.summary}
                  </p>
                  <div className="border-t border-slate-200 dark:border-[#1E3440] pt-2.5 space-y-1">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      Ciri Gejala Lapangan
                    </h3>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {activeOpt.symptoms.map((s) => (
                        <li key={s}>{s}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                <AtlasAiScreeningCard
                  aiLoading={aiLoading}
                  aiPreviewUrl={aiPreviewUrl}
                  aiError={aiError}
                  aiResult={aiResult}
                  onUpload={(e) => void handlePhotoUpload(e)}
                  onClear={handleClearPhotoScreening}
                  canJump={Boolean(
                    aiResult &&
                      (COFFEE_OPTS.some((o) => o.id === aiResult.targetId) ||
                        COFFEE_DEFICIENCIES.some((d) => d.id === aiResult.targetId))
                  )}
                  onJumpToTarget={(targetId) => {
                    if (COFFEE_OPTS.some((o) => o.id === targetId)) {
                      setOptFilter('all');
                      setSelectedOptId(targetId);
                      setOptCheckedIds([]);
                      selectPanel('opt');
                    } else {
                      setZoneFilterDef('all');
                      setSelectedDefId(targetId);
                      setDefCheckedIds([]);
                      selectPanel('hara');
                    }
                  }}
                />
              </div>

              {/* Right bento column: Evidence meter + Checklist tiles + PHT + Field Log */}
              <section className="lg:col-span-7 rounded-lg border border-slate-300/80 dark:border-[#1E3440] bg-white dark:bg-[#0F1E26] p-4 space-y-4">
                <div className="space-y-3">
                  <AtlasEvidenceMeter
                    score={optGate.score}
                    threshold={75}
                    unlocked={optGate.unlockedChemicalPht}
                    label="1. Cek Skor Bukti Gejala (Gembok PHT Kimiawi)"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeOpt.evidenceChecklist.map((item) => (
                      <AtlasChecklistTile
                        key={item.id}
                        label={item.label}
                        weight={item.weight}
                        checked={optCheckedIds.includes(item.id)}
                        onToggle={() => toggleCheck(optCheckedIds, setOptCheckedIds, item.id)}
                      />
                    ))}
                  </div>

                  <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                    {optGate.gateTier} — {optGate.tierSummary}
                  </p>
                </div>

                <div className="border-t border-slate-200 dark:border-[#1E3440] pt-3.5 space-y-2.5">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    2. Tindakan PHT Konservatif &amp; Hayati (Prioritas Utama)
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeOpt.conservativePhtActions.map((act, i) => {
                      const spanFull =
                        activeOpt.conservativePhtActions.length % 2 === 1 &&
                        i === activeOpt.conservativePhtActions.length - 1;
                      return (
                        <div
                          key={act}
                          className={`p-2.5 rounded-md bg-slate-50 dark:bg-[#0B161D] border border-slate-200 dark:border-[#1E3440] text-xs text-slate-700 dark:text-slate-200 flex items-start gap-2 ${
                            spanFull ? 'sm:col-span-2' : ''
                          }`}
                        >
                          <span className="font-mono tabular-nums text-[10px] font-bold text-[#0C4A5E] dark:text-[#38BDF8] pt-0.5 shrink-0">
                            {String(i + 1).padStart(2, '0')}
                          </span>
                          <span className="leading-snug">{act}</span>
                        </div>
                      );
                    })}
                  </div>

                  {!optGate.unlockedChemicalPht ? (
                    <div className="p-3 rounded-md border border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                      <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                      <span>
                        Produk kimiawi, merek substitusi &amp; takaran sendok/tutup botol terbuka otomatis setelah skor bukti mencapai minimal <strong>75%</strong>.
                      </span>
                    </div>
                  ) : (
                    <div className="rounded-md border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/20 overflow-hidden">
                      <button
                        type="button"
                        onClick={() => setIsOptChemOpen((o) => !o)}
                        aria-expanded={isOptChemOpen}
                        className="w-full p-3 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-sky-100/50 dark:hover:bg-sky-950/40 transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <h4 className="text-xs font-bold text-[#0C4A5E] dark:text-[#7DD3FC] flex items-center gap-1.5">
                            <Droplets className="w-4 h-4 shrink-0" aria-hidden="true" />
                            <span>Opsi Produk Kimiawi, Substitusi &amp; Kalkulator Tangki</span>
                          </h4>
                          <p className="text-[11px] text-slate-600 dark:text-[#8CB0C2] mt-0.5">
                            {activeOpt.chemicalProducts.length} pilihan merek · Tangki {tankSize} L
                          </p>
                        </div>
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0C4A5E] dark:text-[#7DD3FC] shrink-0">
                          {isOptChemOpen ? 'Tutup' : 'Buka'}
                          {isOptChemOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </span>
                      </button>

                      {isOptChemOpen && (
                        <div className="px-3 pb-3 space-y-3 border-t border-sky-200/80 dark:border-sky-900/70 pt-3">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                              Ukuran Tangki Semprot:
                            </span>
                            <div className="flex flex-wrap items-center gap-1">
                              {([14, 16, 20] as const).map((vol) => (
                                <button
                                  key={vol}
                                  type="button"
                                  onClick={() => {
                                    setCustomTankMode(false);
                                    setTankSize(vol);
                                    setCustomTankDraft(String(vol));
                                  }}
                                  className={`px-2.5 py-1 rounded-md text-xs font-mono font-bold ${
                                    !customTankMode && tankSize === vol
                                      ? 'bg-[#0C4A5E] dark:bg-[#38BDF8] text-white dark:text-[#081217]'
                                      : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                                  }`}
                                >
                                  {vol} L
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => setCustomTankMode(true)}
                                className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                                  customTankMode
                                    ? 'bg-[#0C4A5E] dark:bg-[#38BDF8] text-white dark:text-[#081217]'
                                    : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                Manual
                              </button>
                              {customTankMode && (
                                <div className="inline-flex items-center gap-1 ml-1">
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    aria-label="Volume tangki semprot manual (liter)"
                                    value={customTankDraft}
                                    onChange={(e) => {
                                      const draft = sanitizeDecimalDraft(e.target.value);
                                      setCustomTankDraft(draft);
                                      const parsed = parseFlexibleDecimal(draft);
                                      if (Number.isFinite(parsed) && parsed > 0) {
                                        setTankSize(Math.max(1, Math.min(5000, Number(parsed.toFixed(1)))));
                                      }
                                    }}
                                    placeholder="Mis. 18"
                                    className="w-16 min-h-[28px] px-2 py-0.5 rounded-md border border-sky-400 dark:border-sky-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
                                  />
                                  <span className="text-[11px] font-semibold">L</span>
                                </div>
                              )}
                            </div>
                          </div>
                          <div className="p-2.5 rounded-md bg-white/80 dark:bg-slate-900/80 border border-sky-200/80 dark:border-sky-900 text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                            {FARMING_MEASURES_GUIDE.map((g) => (
                              <p key={g}>• {g}</p>
                            ))}
                          </div>
                          <div className="space-y-2.5">
                            {activeOpt.chemicalProducts.map((prod) => renderChemicalProductCard(prod))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-200 dark:border-[#1E3440] pt-3.5 flex flex-wrap items-end gap-3">
                  <div className="w-32">
                    <label htmlFor="opt-trees-atlas" className="block text-[11px] font-semibold mb-1">
                      Pohon Bergejala
                    </label>
                    <input
                      id="opt-trees-atlas"
                      type="number"
                      min={1}
                      value={affectedTreesInput}
                      onChange={(e) => setAffectedTreesInput(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B161D] text-xs font-mono tabular-nums"
                    />
                  </div>
                  <div className="flex-1 min-w-[180px]">
                    <label htmlFor="opt-notes-atlas" className="block text-[11px] font-semibold mb-1">
                      Catatan Sensus
                    </label>
                    <input
                      id="opt-notes-atlas"
                      type="text"
                      value={optNotesInput}
                      onChange={(e) => setOptNotesInput(e.target.value)}
                      placeholder="Contoh: Baris 2-5 dekat naungan rapat"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#0B161D] text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSaveDiagnosisLog('opt')}
                    className="min-h-[40px] px-4 py-2 rounded-md bg-[#0C4A5E] dark:bg-[#38BDF8] text-white dark:text-[#081217] text-xs font-bold hover:opacity-90 flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Simpan ke Field Log
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}

        {subView === 'opt' && isRoastery && (
          <div className="space-y-6">
            {/* Stage 1: Full-width Expandable Vinyl-Spine Poster Gallery */}
            <RoasteryOptSpineStage
              opts={filteredOpts}
              activeOpt={activeOpt}
              optFilter={optFilter}
              onFilterChange={(f) => {
                setOptFilter(f);
                const nextList = f === 'all' ? COFFEE_OPTS : COFFEE_OPTS.filter((o) => o.category === f);
                if (nextList.length > 0 && !nextList.some((o) => o.id === selectedOptId)) {
                  setSelectedOptId(nextList[0].id);
                  setOptCheckedIds([]);
                }
              }}
              onSelectOpt={(id) => {
                setSelectedOptId(id);
                setOptCheckedIds([]);
              }}
              onExpandActive={() =>
                setLightboxImage({
                  url: activeOpt.imageUrl,
                  title: `${activeOpt.name} (${activeOpt.latinName})`,
                  caption: activeOpt.imageCaption,
                })
              }
            />

            {/* Stage 2: Open Broadsheet (Left narrative on canvas + Right Cupping Receipt) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
              {/* Left open editorial column — no enclosing card box */}
              <div className="lg:col-span-5 space-y-5">
                <div className="space-y-2 pb-4 border-b border-[#D8C9B5] dark:border-[#3A2B22]">
                  <p className="text-xs italic font-display text-[#8B5A3C] dark:text-[#D49A6A]">
                    {activeOpt.imageCaption}
                  </p>
                  <p className="font-display text-[15px] text-[#3F2E23] dark:text-[#E5D7C8] leading-relaxed">
                    {activeOpt.summary}
                  </p>
                </div>

                <div className="space-y-2">
                  <h3 className="font-display font-bold text-sm text-[#241812] dark:text-[#F5ECE2]">
                    Ciri Gejala Lapangan
                  </h3>
                  <ul className="space-y-2 text-xs sm:text-[13px] text-[#4A382B] dark:text-[#D9C7B6]">
                    {activeOpt.symptoms.map((s, i) => (
                      <li key={s} className="flex items-start gap-2.5 pb-2 border-b border-dotted border-[#D8C9B5] dark:border-[#3A2B22] last:border-b-0 last:pb-0">
                        <span className="font-display italic font-bold text-[#8B5A3C] dark:text-[#E0A16A] shrink-0 w-5">
                          {toRomanIndex(i)}.
                        </span>
                        <span className="leading-snug">{s}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2 pt-2">
                  <h3 className="font-display font-bold text-sm text-[#241812] dark:text-[#F5ECE2]">
                    Penanganan Konservatif &amp; Hayati
                  </h3>
                  <ol className="space-y-2 text-xs sm:text-[13px] text-[#4A382B] dark:text-[#D9C7B6]">
                    {activeOpt.conservativePhtActions.map((act, i) => (
                      <li
                        key={act}
                        className="flex items-start gap-2.5 pb-2 border-b border-dotted border-[#D8C9B5] dark:border-[#3A2B22] last:border-b-0 last:pb-0"
                      >
                        <span className="font-mono tabular-nums text-[11px] font-bold text-[#A0522D] dark:text-[#E0A16A] shrink-0 pt-0.5 w-5">
                          0{i + 1}
                        </span>
                        <span className="leading-snug">{act}</span>
                      </li>
                    ))}
                  </ol>
                </div>

                <RoasteryPhotoNoteCard
                  aiLoading={aiLoading}
                  aiPreviewUrl={aiPreviewUrl}
                  aiError={aiError}
                  aiResult={aiResult}
                  onUpload={(e) => void handlePhotoUpload(e)}
                  onClear={handleClearPhotoScreening}
                  canJump={Boolean(
                    aiResult &&
                      (COFFEE_OPTS.some((o) => o.id === aiResult.targetId) ||
                        COFFEE_DEFICIENCIES.some((d) => d.id === aiResult.targetId))
                  )}
                  onJumpToTarget={(targetId) => {
                    if (COFFEE_OPTS.some((o) => o.id === targetId)) {
                      setOptFilter('all');
                      setSelectedOptId(targetId);
                      setOptCheckedIds([]);
                      selectPanel('opt');
                    } else {
                      setZoneFilterDef('all');
                      setSelectedDefId(targetId);
                      setDefCheckedIds([]);
                      selectPanel('hara');
                    }
                  }}
                />
              </div>

              {/* Right column: Specialty Coffee Cupping / Diagnosis Ticket */}
              <section className="lg:col-span-7 border-y-2 border-dashed border-[#C9B9A3] dark:border-[#49382E] bg-[#FFFDF8] dark:bg-[#1B1410] px-4 py-5 sm:px-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[#EAE0D1] dark:border-[#342720]">
                  <span className="font-mono text-[11px] font-semibold tracking-wider text-[#6E5646] dark:text-[#C5AE9B] uppercase">
                    Tiket Uji Bukti · {activeOpt.name}
                  </span>
                  <span className="font-mono tabular-nums text-[11px] text-[#8B5A3C] dark:text-[#E0A16A]">
                    Cek ulang +{activeOpt.recheckDays} hari
                  </span>
                </div>

                <RoasteryEvidenceDial
                  score={optGate.score}
                  threshold={75}
                  unlocked={optGate.unlockedChemicalPht}
                  heading="Diagnosis Bertahap (Ambang Kimiawi ≥ 75%)"
                  caption={`${optGate.gateTier} — ${optGate.tierSummary}`}
                />

                <div className="divide-y divide-dotted divide-[#DED2C0] dark:divide-[#342720]">
                  {activeOpt.evidenceChecklist.map((item) => (
                    <RoasteryChecklistRow
                      key={item.id}
                      label={item.label}
                      weight={item.weight}
                      checked={optCheckedIds.includes(item.id)}
                      onToggle={() => toggleCheck(optCheckedIds, setOptCheckedIds, item.id)}
                    />
                  ))}
                </div>

                {!optGate.unlockedChemicalPht ? (
                  <div className="p-3 rounded-sm border border-dashed border-[#D6A982] dark:border-[#6B4423] bg-[#FBF2E6] dark:bg-[#261810] text-xs text-[#6B3818] dark:text-[#E8C09B] flex items-start gap-2">
                    <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Rekomendasi bahan kimiawi, merek substitusi &amp; takaran sendok/tutup botol terbuka setelah skor bukti mencapai minimal <strong>75%</strong>.
                    </span>
                  </div>
                ) : (
                  <div className="rounded-sm border border-[#DFBFA1] dark:border-[#7C3A1B] bg-[#F6E7D8]/50 dark:bg-[#2A1B13] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setIsOptChemOpen((o) => !o)}
                      aria-expanded={isOptChemOpen}
                      className="w-full p-3 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[#F6E7D8] dark:hover:bg-[#342218] transition-colors cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <h4 className="font-display font-bold text-xs text-[#5C2D16] dark:text-[#E8B685] flex items-center gap-1.5">
                          <Droplets className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Opsi Produk Kimiawi, Substitusi &amp; Kalkulator Tangki</span>
                        </h4>
                        <p className="text-[11px] text-[#7B6251] dark:text-[#C5AE9B] mt-0.5">
                          {activeOpt.chemicalProducts.length} pilihan merek · Tangki {tankSize} L
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5C2D16] dark:text-[#E8B685] shrink-0">
                        {isOptChemOpen ? 'Tutup' : 'Buka'}
                        {isOptChemOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </span>
                    </button>

                    {isOptChemOpen && (
                      <div className="px-3 pb-3 space-y-3 border-t border-[#DFBFA1]/70 dark:border-[#5C2D16] pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#5C2D16] dark:text-[#E8B685]">
                            Ukuran Tangki Semprot:
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            {([14, 16, 20] as const).map((vol) => (
                              <button
                                key={vol}
                                type="button"
                                onClick={() => {
                                  setCustomTankMode(false);
                                  setTankSize(vol);
                                  setCustomTankDraft(String(vol));
                                }}
                                className={`px-2.5 py-1 rounded-sm text-xs font-mono font-bold ${
                                  !customTankMode && tankSize === vol
                                    ? 'bg-[#5C2D16] dark:bg-[#E0A16A] text-[#FFFDF8] dark:text-[#1A110C]'
                                    : 'bg-[#FFFDF8] dark:bg-[#1E1612] border border-[#DED2C0] dark:border-[#3E2F26]'
                                }`}
                              >
                                {vol} L
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => setCustomTankMode(true)}
                              className={`px-2.5 py-1 rounded-sm text-xs font-bold ${
                                customTankMode
                                  ? 'bg-[#5C2D16] dark:bg-[#E0A16A] text-[#FFFDF8] dark:text-[#1A110C]'
                                  : 'bg-[#FFFDF8] dark:bg-[#1E1612] border border-[#DED2C0] dark:border-[#3E2F26]'
                              }`}
                            >
                              Manual
                            </button>
                            {customTankMode && (
                              <div className="inline-flex items-center gap-1 ml-1">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  aria-label="Volume tangki semprot manual (liter)"
                                  value={customTankDraft}
                                  onChange={(e) => {
                                    const draft = sanitizeDecimalDraft(e.target.value);
                                    setCustomTankDraft(draft);
                                    const parsed = parseFlexibleDecimal(draft);
                                    if (Number.isFinite(parsed) && parsed > 0) {
                                      setTankSize(Math.max(1, Math.min(5000, Number(parsed.toFixed(1)))));
                                    }
                                  }}
                                  placeholder="Mis. 18"
                                  className="w-16 min-h-[28px] px-2 py-0.5 rounded-sm border border-[#A0522D] dark:border-[#E0A16A] bg-[#FFFDF8] dark:bg-[#140F0C] text-xs font-mono tabular-nums"
                                />
                                <span className="text-[11px] font-semibold">L</span>
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="p-2.5 rounded-sm bg-[#FFFDF8]/85 dark:bg-[#1E1612]/90 border border-[#DED2C0] dark:border-[#3E2F26] text-[11px] text-[#5B4638] dark:text-[#C5AE9B] space-y-0.5">
                          {FARMING_MEASURES_GUIDE.map((g) => (
                            <p key={g}>• {g}</p>
                          ))}
                        </div>
                        <div className="space-y-2.5">
                          {activeOpt.chemicalProducts.map((prod) => renderChemicalProductCard(prod))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="border-t border-dotted border-[#D3C3AE] dark:border-[#3E2F26] pt-3.5 flex flex-wrap items-end gap-3">
                  <div className="w-28">
                    <label htmlFor="opt-trees-roastery" className="block text-[11px] font-semibold text-[#4A382B] dark:text-[#D9C7B6] mb-1">
                      Pohon Bergejala
                    </label>
                    <input
                      id="opt-trees-roastery"
                      type="number"
                      min={1}
                      value={affectedTreesInput}
                      onChange={(e) => setAffectedTreesInput(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-sm border border-[#C9B9A3] dark:border-[#49382E] bg-[#FAF5EC] dark:bg-[#140F0C] text-xs font-mono tabular-nums text-[#241812] dark:text-[#F5ECE2]"
                    />
                  </div>
                  <div className="flex-1 min-w-[180px]">
                    <label htmlFor="opt-notes-roastery" className="block text-[11px] font-semibold text-[#4A382B] dark:text-[#D9C7B6] mb-1">
                      Catatan Sensus
                    </label>
                    <input
                      id="opt-notes-roastery"
                      type="text"
                      value={optNotesInput}
                      onChange={(e) => setOptNotesInput(e.target.value)}
                      placeholder="Contoh: Baris 2-5 dekat naungan rapat"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-sm border border-[#C9B9A3] dark:border-[#49382E] bg-[#FAF5EC] dark:bg-[#140F0C] text-xs text-[#241812] dark:text-[#F5ECE2]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleSaveDiagnosisLog('opt')}
                    className="min-h-[40px] px-4 py-2 rounded-sm bg-[#5C2D16] dark:bg-[#E0A16A] text-[#FFFDF8] dark:text-[#1A110C] text-xs font-bold hover:opacity-90 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Simpan ke Field Log
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}

        {subView === 'opt' && !isAtlas && !isRoastery && (
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
          {/* Left selector & Photo screening */}
          <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-20">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Daftar OPT Utama Kopi ({filteredOpts.length})
                </h2>
                <div className="inline-flex gap-1 p-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-[11px]">
                  {(['all', 'hama', 'penyakit'] as const).map((f) => (
                    <button
                      key={f}
                      type="button"
                      onClick={() => {
                        setOptFilter(f);
                        const nextList = f === 'all' ? COFFEE_OPTS : COFFEE_OPTS.filter((o) => o.category === f);
                        if (nextList.length > 0 && !nextList.some((o) => o.id === selectedOptId)) {
                          setSelectedOptId(nextList[0].id);
                          setOptCheckedIds([]);
                        }
                      }}
                      className={`px-2.5 py-1 rounded-md font-semibold ${
                        optFilter === f ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {f === 'all' ? 'Semua' : f === 'hama' ? 'Hama' : 'Penyakit'}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-1.5">
                {filteredOpts.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setSelectedOptId(opt.id);
                      setOptCheckedIds([]);
                    }}
                    className={`w-full p-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                      activeOpt.id === opt.id
                        ? 'border-[#1B4332] bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <img
                      src={opt.imageUrl}
                      alt={opt.name}
                      loading="lazy"
                      className="w-11 h-11 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white truncate">{opt.name}</span>
                      </div>
                      <p className="text-[11px] italic text-slate-500 dark:text-slate-400 truncate">
                        {opt.latinName} · {opt.zoneLabel}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Foto & Skrining Gejala AI */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
              <div className="flex items-start gap-3">
                {!macroImgError && (
                  <img
                    src={coffeeCherryMacroImg}
                    alt="Referensi visual daun dan buah kopi sehat"
                    referrerPolicy="no-referrer"
                    onError={() => setMacroImgError(true)}
                    className="w-16 h-16 rounded-xl object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                  />
                )}
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <Camera className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
                    Foto &amp; Skrining Gejala Lapangan
                  </h3>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Unggah foto daun atau buah cherry kopi untuk skrining awal berbantuan AI sebelum verifikasi sensus.
                  </p>
                </div>
              </div>

              <label
                aria-disabled={aiLoading}
                className={`min-h-[42px] w-full px-4 py-2 rounded-xl border border-dashed border-slate-300 dark:border-slate-700 flex items-center justify-center gap-2 text-xs font-semibold transition-colors ${
                  aiLoading
                    ? 'opacity-70 cursor-wait bg-slate-50 dark:bg-slate-800/50 text-slate-600 dark:text-slate-300'
                    : 'hover:border-[#1B4332] dark:hover:border-emerald-500 cursor-pointer text-slate-800 dark:text-slate-100'
                }`}
              >
                {aiLoading ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
                ) : (
                  <Camera className="w-4 h-4" aria-hidden="true" />
                )}
                <span>
                  {aiLoading
                    ? 'Menganalisis foto gejala...'
                    : aiPreviewUrl
                      ? 'Ganti Foto Gejala Kopi'
                      : 'Pilih / Ambil Foto Gejala Kopi'}
                </span>
                <input
                  type="file"
                  accept="image/*"
                  disabled={aiLoading}
                  onChange={(e) => void handlePhotoUpload(e)}
                  className="sr-only"
                />
              </label>

              {aiPreviewUrl && (
                <div className="flex items-center gap-3 p-2 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700">
                  <img
                    src={aiPreviewUrl}
                    alt="Pratinjau foto gejala yang diunggah"
                    className="w-16 h-16 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700 bg-white"
                  />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200">
                      {aiLoading ? 'Sedang memeriksa gejala daun/buah...' : 'Foto gejala siap diperiksa'}
                    </p>
                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={handleClearPhotoScreening}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 disabled:opacity-50"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                      Hapus Foto
                    </button>
                  </div>
                </div>
              )}

              {aiError && (
                <div
                  role="alert"
                  className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/70 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2"
                >
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
                  <span>{aiError}</span>
                </div>
              )}

              {aiResult && (
                <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs space-y-2">
                  <div className="space-y-0.5">
                    <p className="font-bold text-slate-900 dark:text-white">
                      Dugaan Awal: {aiResult.suspectedName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Keyakinan: {aiResult.confidenceLabel} · Tetap verifikasi lewat sensus lapangan
                    </p>
                  </div>

                  {aiResult.visualObservations.length > 0 && (
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">Ciri Visual Terlihat:</p>
                      <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                        {aiResult.visualObservations.map((v, idx) => (
                          <li key={`${idx}-${v}`}>{v}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {aiResult.immediateFieldSteps.length > 0 && (
                    <div className="space-y-0.5">
                      <p className="font-semibold text-slate-800 dark:text-slate-200">Langkah Verifikasi Lapangan:</p>
                      <ul className="list-disc pl-4 space-y-0.5 text-slate-600 dark:text-slate-300">
                        {aiResult.immediateFieldSteps.map((step, idx) => (
                          <li key={`${idx}-${step}`}>{step}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {(COFFEE_OPTS.some((o) => o.id === aiResult.targetId) ||
                    COFFEE_DEFICIENCIES.some((d) => d.id === aiResult.targetId)) && (
                    <button
                      type="button"
                      onClick={() => {
                        if (COFFEE_OPTS.some((o) => o.id === aiResult.targetId)) {
                          setOptFilter('all');
                          setSelectedOptId(aiResult.targetId);
                          setOptCheckedIds([]);
                          selectPanel('opt');
                        } else {
                          setZoneFilterDef('all');
                          setSelectedDefId(aiResult.targetId);
                          setDefCheckedIds([]);
                          selectPanel('hara');
                        }
                      }}
                      className="text-xs font-bold text-[#1B4332] dark:text-emerald-300 underline"
                    >
                      Buka Checklist Validasi {aiResult.suspectedName}
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Right: Photo Reference, Evidence-Gated Diagnosis & Chemical Tank Calculator */}
          <div className="lg:col-span-7 space-y-3.5">
            <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 border-b border-slate-200 dark:border-slate-800 pb-3 items-start">
                <div className="sm:col-span-7 space-y-1">
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {activeOpt.category === 'hama' ? 'Hama' : 'Penyakit'} · {activeOpt.zoneLabel} · Risiko: {activeOpt.severityPotential}
                  </p>
                  <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {activeOpt.name} ({activeOpt.latinName})
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{activeOpt.summary}</p>
                </div>

                {/* Diagnostic Reference Photo */}
                <div className="sm:col-span-5 space-y-1">
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxImage({
                        url: activeOpt.imageUrl,
                        title: `${activeOpt.name} (${activeOpt.latinName})`,
                        caption: activeOpt.imageCaption,
                      })
                    }
                    className="group relative w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 block text-left"
                  >
                    <img
                      src={activeOpt.imageUrl}
                      alt={activeOpt.imageCaption}
                      className="w-full h-32 object-cover group-hover:scale-[1.02] transition-transform duration-200"
                    />
                    <span className="absolute bottom-2 right-2 px-2 py-1 rounded-md bg-black/65 text-white text-[10px] font-semibold flex items-center gap-1">
                      <Expand className="w-3 h-3" aria-hidden="true" />
                      Perbesar Foto
                    </span>
                  </button>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{activeOpt.imageCaption}</p>
                </div>
              </div>

              <div className="space-y-1">
                <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">Ciri Gejala Lapangan:</h3>
                <ul className="list-disc pl-4 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                  {activeOpt.symptoms.map((s) => (
                    <li key={s}>{s}</li>
                  ))}
                </ul>
              </div>

              {/* 1. Diagnosis Bertahap (Evidence Score 0-100%) */}
              <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                    1. Diagnosis Bertahap (Gembok Kimiawi PHT · Ambang ≥ 75%)
                  </h3>
                  <span
                    className={`text-xs font-mono tabular-nums font-bold flex items-center gap-1 ${
                      optGate.unlockedChemicalPht
                        ? 'text-emerald-700 dark:text-emerald-300'
                        : 'text-amber-700 dark:text-amber-300'
                    }`}
                  >
                    {optGate.unlockedChemicalPht ? (
                      <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                    ) : (
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    Skor Bukti: {optGate.score}%
                  </span>
                </div>

                <div className="space-y-2">
                  {activeOpt.evidenceChecklist.map((item) => (
                    <label
                      key={item.id}
                      className="flex items-start gap-2.5 text-xs cursor-pointer p-2 rounded-lg hover:bg-white dark:hover:bg-slate-900"
                    >
                      <input
                        type="checkbox"
                        checked={optCheckedIds.includes(item.id)}
                        onChange={() => toggleCheck(optCheckedIds, setOptCheckedIds, item.id)}
                        className="mt-0.5 w-4 h-4 accent-[#1B4332]"
                      />
                      <span className="flex-1 text-slate-700 dark:text-slate-200">{item.label}</span>
                      <span className="font-mono text-[11px] text-slate-400">+{item.weight}%</span>
                    </label>
                  ))}
                </div>

                <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {optGate.gateTier} — {optGate.tierSummary}
                </p>
              </div>

              {/* 2. Pengendalian Terpadu (Konservatif + Chemical Gate) */}
              <div className="space-y-3">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  2. Tindakan PHT Konservatif &amp; Hayati (Prioritas Utama)
                </h3>
                <ul className="list-disc pl-4 space-y-1 text-xs text-slate-700 dark:text-slate-300">
                  {activeOpt.conservativePhtActions.map((act) => (
                    <li key={act}>{act}</li>
                  ))}
                </ul>

                {!optGate.unlockedChemicalPht ? (
                  <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/70 dark:border-amber-900 dark:bg-amber-950/30 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                    <span>
                      Rekomendasi produk kimiawi, merek substitusi &amp; takaran sendok/tutup botol dikunci hingga skor bukti lapangan mencapai minimal{' '}
                      <strong>75%</strong> untuk mencegah penyemprotan pestisida yang tidak perlu.
                    </span>
                  </div>
                ) : (
                  <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setIsOptChemOpen((o) => !o)}
                      aria-expanded={isOptChemOpen}
                      className="w-full p-3.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-emerald-100/40 dark:hover:bg-emerald-950/40 transition-colors"
                    >
                      <div className="min-w-0 flex-1">
                        <h4 className="text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                          <Droplets className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span>Opsi Produk Kimiawi, Substitusi &amp; Kalkulator Tangki</span>
                        </h4>
                        <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                          {activeOpt.chemicalProducts.length} pilihan merek &amp; bahan aktif · Tangki {tankSize} L
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 shrink-0">
                        {isOptChemOpen ? 'Tutup' : 'Buka'}
                        {isOptChemOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                      </span>
                    </button>

                    {isOptChemOpen && (
                      <div className="px-3.5 pb-3.5 space-y-3 border-t border-emerald-200/70 dark:border-emerald-900/70 pt-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">
                            Ukuran Tangki Semprot:
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            {([14, 16, 20] as const).map((vol) => (
                              <button
                                key={vol}
                                type="button"
                                onClick={() => {
                                  setCustomTankMode(false);
                                  setTankSize(vol);
                                  setCustomTankDraft(String(vol));
                                }}
                                className={`px-2.5 py-1 rounded-md text-xs font-mono font-bold ${
                                  !customTankMode && tankSize === vol
                                    ? 'bg-[#1B4332] text-white'
                                    : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                                }`}
                              >
                                {vol} L
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => setCustomTankMode(true)}
                              className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                                customTankMode
                                  ? 'bg-[#1B4332] text-white'
                                  : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              Manual
                            </button>
                            {customTankMode && (
                              <div className="inline-flex items-center gap-1 ml-1">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  aria-label="Volume tangki semprot manual (liter)"
                                  value={customTankDraft}
                                  onChange={(e) => {
                                    const draft = sanitizeDecimalDraft(e.target.value);
                                    setCustomTankDraft(draft);
                                    const parsed = parseFlexibleDecimal(draft);
                                    if (Number.isFinite(parsed) && parsed > 0) {
                                      setTankSize(Math.max(1, Math.min(5000, Number(parsed.toFixed(1)))));
                                    }
                                  }}
                                  placeholder="Mis. 18"
                                  className="w-16 min-h-[28px] px-2 py-0.5 rounded-md border border-emerald-400 dark:border-emerald-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
                                />
                                <span className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">L</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-emerald-200/80 dark:border-emerald-900 text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                          {FARMING_MEASURES_GUIDE.map((g) => (
                            <p key={g}>• {g}</p>
                          ))}
                        </div>

                        <div className="space-y-2.5">
                          {activeOpt.chemicalProducts.map((prod) => renderChemicalProductCard(prod))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Save to Field Log */}
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 flex flex-wrap items-end gap-3">
                <div className="w-32">
                  <label htmlFor="opt-trees" className="block text-[11px] font-semibold mb-1">Pohon Bergejala</label>
                  <input
                    id="opt-trees"
                    type="number"
                    min={1}
                    value={affectedTreesInput}
                    onChange={(e) => setAffectedTreesInput(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono tabular-nums"
                  />
                </div>
                <div className="flex-1 min-w-[180px]">
                  <label htmlFor="opt-notes" className="block text-[11px] font-semibold mb-1">Catatan Sensus</label>
                  <input
                    id="opt-notes"
                    type="text"
                    value={optNotesInput}
                    onChange={(e) => setOptNotesInput(e.target.value)}
                    placeholder="Contoh: Baris 2-5 dekat naungan rapat"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => void handleSaveDiagnosisLog('opt')}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] flex items-center gap-1.5"
                >
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Simpan ke Field Log
                </button>
              </div>
            </section>
          </div>
        </div>
        )}

        {/* PANEL 2: DEFISIENSI HARA */}
        {subView === 'hara' && isAtlas && (
          <div className="space-y-4">
            <AtlasHaraCardDeck
              defs={filteredDefs}
              activeDef={activeDef}
              zoneFilterDef={zoneFilterDef}
              onZoneChange={(nextZone) => {
                setZoneFilterDef(nextZone);
                const nextList =
                  nextZone === 'all'
                    ? COFFEE_DEFICIENCIES
                    : COFFEE_DEFICIENCIES.filter((d) => d.zone === nextZone);
                if (nextList.length > 0 && !nextList.some((d) => d.id === selectedDefId)) {
                  setSelectedDefId(nextList[0].id);
                  setDefCheckedIds([]);
                }
              }}
              onSelectDef={(id) => {
                setSelectedDefId(id);
                setDefCheckedIds([]);
              }}
            />

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
              <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-16">
                <AtlasSpecimenHero
                  imageUrl={activeDef.imageUrl}
                  imageCaption={activeDef.imageCaption}
                  kicker={activeDef.zoneLabel}
                  title={activeDef.title}
                  symbol={activeDef.symbol}
                  accentColor={activeDef.accentColor}
                  onExpand={() =>
                    setLightboxImage({
                      url: activeDef.imageUrl,
                      title: activeDef.title,
                      caption: activeDef.imageCaption,
                    })
                  }
                />

                <div className="rounded-lg border border-slate-300/80 dark:border-[#1E3440] bg-white dark:bg-[#0F1E26] p-3.5 space-y-2">
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    {activeDef.summary}
                  </p>
                  <div className="border-t border-slate-200 dark:border-[#1E3440] pt-2.5 space-y-1">
                    <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                      Ciri Visual Utama
                    </h3>
                    <ul className="list-disc pl-4 space-y-1 text-xs text-slate-600 dark:text-slate-300">
                      {activeDef.visualCues.map((c) => (
                        <li key={c}>{c}</li>
                      ))}
                    </ul>
                  </div>
                </div>

                {detailMode === 'profesional' && (
                  <div className="rounded-lg border border-slate-300/80 dark:border-[#1E3440] bg-white dark:bg-[#0F1E26] p-3.5 space-y-1.5 text-xs">
                    <h3 className="font-bold text-slate-900 dark:text-white">
                      Protokol Leaf Sampling Kopi (Daun Pasangan ke-3/4)
                    </h3>
                    <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                      Ambil sampel pasangan daun ke-3 atau ke-4 dari ujung cabang plagiotrop di 4 arah mata angin pada 20 pohon acak per blok.
                    </p>
                  </div>
                )}
              </div>

              <section className="lg:col-span-7 rounded-lg border border-slate-300/80 dark:border-[#1E3440] bg-white dark:bg-[#0F1E26] p-4 space-y-4">
                <div className="space-y-3">
                  <AtlasEvidenceMeter
                    score={defGate.score}
                    label="Checklist Validasi Gejala Hara"
                  />

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {activeDef.diagnosticChecklist.map((item) => (
                      <AtlasChecklistTile
                        key={item.id}
                        label={item.label}
                        weight={item.weight}
                        checked={defCheckedIds.includes(item.id)}
                        onToggle={() => toggleCheck(defCheckedIds, setDefCheckedIds, item.id)}
                      />
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs border-t border-slate-200 dark:border-[#1E3440] pt-3.5">
                  <div className="p-3 rounded-md bg-slate-50 dark:bg-[#0B161D] border border-slate-200 dark:border-[#1E3440] space-y-1">
                    <p className="font-bold text-slate-900 dark:text-white">Dosis Koreksi Tanah (Utama)</p>
                    <p className="text-slate-600 dark:text-slate-300 leading-snug">{activeDef.soilCorrectionDose}</p>
                  </div>
                  <div className="p-3 rounded-md bg-slate-50 dark:bg-[#0B161D] border border-slate-200 dark:border-[#1E3440] space-y-1">
                    <p className="font-bold text-slate-900 dark:text-white">Pupuk Daun / Foliar (Penolong)</p>
                    <p className="text-slate-600 dark:text-slate-300 leading-snug">{activeDef.foliarCorrectionDose}</p>
                  </div>
                </div>

                <div className="rounded-md border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/20 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setIsDefChemOpen((o) => !o)}
                    aria-expanded={isDefChemOpen}
                    className="w-full p-3 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-sky-100/50 dark:hover:bg-sky-950/40 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <h3 className="text-xs font-bold text-[#0C4A5E] dark:text-[#7DD3FC] flex items-center gap-1.5">
                        <Droplets className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Opsi Produk Kimiawi, Substitusi &amp; Takaran ({activeDef.symbol})</span>
                      </h3>
                      <p className="text-[11px] text-slate-600 dark:text-[#8CB0C2] mt-0.5">
                        {activeDef.chemicalOptions.length} pilihan pupuk &amp; merek · Tangki {tankSize} L
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0C4A5E] dark:text-[#7DD3FC] shrink-0">
                      {isDefChemOpen ? 'Tutup' : 'Buka'}
                      {isDefChemOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                  </button>

                  {isDefChemOpen && (
                    <div className="px-3 pb-3 space-y-3 border-t border-sky-200/80 dark:border-sky-900/70 pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-slate-800 dark:text-slate-200">
                          Ukuran Tangki Semprot / Kocor:
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {([14, 16, 20] as const).map((vol) => (
                            <button
                              key={vol}
                              type="button"
                              onClick={() => {
                                setCustomTankMode(false);
                                setTankSize(vol);
                                setCustomTankDraft(String(vol));
                              }}
                              className={`px-2.5 py-1 rounded-md text-xs font-mono font-bold ${
                                !customTankMode && tankSize === vol
                                  ? 'bg-[#0C4A5E] dark:bg-[#38BDF8] text-white dark:text-[#081217]'
                                  : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                              }`}
                            >
                              {vol} L
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setCustomTankMode(true)}
                            className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                              customTankMode
                                ? 'bg-[#0C4A5E] dark:bg-[#38BDF8] text-white dark:text-[#081217]'
                                : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                            }`}
                          >
                            Manual
                          </button>
                          {customTankMode && (
                            <div className="inline-flex items-center gap-1 ml-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label="Volume tangki kocor/semprot manual (liter)"
                                value={customTankDraft}
                                onChange={(e) => {
                                  const draft = sanitizeDecimalDraft(e.target.value);
                                  setCustomTankDraft(draft);
                                  const parsed = parseFlexibleDecimal(draft);
                                  if (Number.isFinite(parsed) && parsed > 0) {
                                    setTankSize(Math.max(1, Math.min(5000, Number(parsed.toFixed(1)))));
                                  }
                                }}
                                placeholder="Mis. 25"
                                className="w-16 min-h-[28px] px-2 py-0.5 rounded-md border border-sky-400 dark:border-sky-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
                              />
                              <span className="text-[11px] font-semibold">L</span>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-md bg-white/80 dark:bg-slate-900/80 border border-sky-200/80 dark:border-sky-900 text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                        {FARMING_MEASURES_GUIDE.map((g) => (
                          <p key={g}>• {g}</p>
                        ))}
                      </div>
                      <div className="space-y-2.5">
                        {activeDef.chemicalOptions.map((prod) => renderChemicalProductCard(prod))}
                      </div>
                    </div>
                  )}
                </div>

                <p className="text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{activeDef.cautionNote}</span>
                </p>

                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => void handleSaveDiagnosisLog('deficiency')}
                    className="min-h-[42px] px-4 py-2 rounded-md bg-[#0C4A5E] dark:bg-[#38BDF8] text-white dark:text-[#081217] text-xs font-bold hover:opacity-90 flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Simpan Diagnosis Hara ke Field Log
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}

        {subView === 'hara' && isRoastery && (
          <div className="space-y-6">
            {/* Stage 1: Full-width Pantone Botanical Nutrient Swatch Bar */}
            <RoasteryHaraSwatchStrip
              defs={filteredDefs}
              activeDef={activeDef}
              zoneFilterDef={zoneFilterDef}
              onZoneChange={(nextZone) => {
                setZoneFilterDef(nextZone);
                const nextList =
                  nextZone === 'all'
                    ? COFFEE_DEFICIENCIES
                    : COFFEE_DEFICIENCIES.filter((d) => d.zone === nextZone);
                if (nextList.length > 0 && !nextList.some((d) => d.id === selectedDefId)) {
                  setSelectedDefId(nextList[0].id);
                  setDefCheckedIds([]);
                }
              }}
              onSelectDef={(id) => {
                setSelectedDefId(id);
                setDefCheckedIds([]);
              }}
            />

            {/* Stage 2: Open Broadsheet (Left photo + prose on canvas, Right Brew-Recipe Ledger) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
              <div className="lg:col-span-5 space-y-4">
                <button
                  type="button"
                  onClick={() =>
                    setLightboxImage({
                      url: activeDef.imageUrl,
                      title: activeDef.title,
                      caption: activeDef.imageCaption,
                    })
                  }
                  className="group relative block w-full overflow-hidden rounded-lg bg-[#1A110C] text-left cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A0522D]"
                >
                  <div className="relative aspect-[16/10] w-full">
                    <img
                      src={activeDef.imageUrl}
                      alt={activeDef.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#140D09]/75 via-transparent to-transparent" />
                    <span
                      className="absolute top-3 left-3 w-10 h-10 rounded-sm flex items-center justify-center font-display text-lg font-bold text-white shadow-md"
                      style={{ backgroundColor: activeDef.accentColor }}
                    >
                      {activeDef.symbol}
                    </span>
                    <span className="absolute bottom-2.5 right-3 px-2.5 py-1 rounded-sm bg-[#140D09]/75 text-[#F5ECE2] text-[10px] font-semibold inline-flex items-center gap-1">
                      <Expand className="w-3 h-3" aria-hidden="true" />
                      Perbesar
                    </span>
                  </div>
                </button>

                <div className="space-y-1.5">
                  <p className="text-[11px] italic font-display text-[#8B5A3C] dark:text-[#D49A6A]">
                    Unsur Esensial · {activeDef.zoneLabel}
                  </p>
                  <h2 className="font-display text-2xl font-bold text-[#241812] dark:text-[#F5ECE2] leading-tight">
                    {activeDef.title}
                  </h2>
                  <p className="text-sm text-[#3F2E23] dark:text-[#E5D7C8] leading-relaxed">
                    {activeDef.summary}
                  </p>
                </div>

                <div className="space-y-1.5 pt-2 border-t border-[#D8C9B5] dark:border-[#3A2B22]">
                  <h3 className="font-display font-bold text-sm text-[#241812] dark:text-[#F5ECE2]">
                    Ciri Visual Utama
                  </h3>
                  <ul className="space-y-2 text-xs sm:text-[13px] text-[#4A382B] dark:text-[#D9C7B6]">
                    {activeDef.visualCues.map((c, i) => (
                      <li key={c} className="flex items-start gap-2.5 pb-2 border-b border-dotted border-[#D8C9B5] dark:border-[#3A2B22] last:border-b-0 last:pb-0">
                        <span className="font-display italic font-bold text-[#8B5A3C] dark:text-[#E0A16A] shrink-0 w-5">
                          {toRomanIndex(i)}.
                        </span>
                        <span className="leading-snug">{c}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {detailMode === 'profesional' && (
                  <div className="pt-3 border-t border-dashed border-[#C9B9A3] dark:border-[#49382E] space-y-1 text-xs">
                    <h3 className="font-display font-bold text-[#241812] dark:text-[#F5ECE2]">
                      Protokol Leaf Sampling (Daun ke-3/4)
                    </h3>
                    <p className="text-[#5B4638] dark:text-[#C5AE9B] leading-relaxed">
                      Ambil pasangan daun ke-3 atau ke-4 dari ujung cabang plagiotrop di 4 arah mata angin pada 20 pohon acak per blok.
                    </p>
                  </div>
                )}
              </div>

              {/* Right Column: Brew-Recipe Correction Ledger */}
              <section className="lg:col-span-7 border-y-2 border-dashed border-[#C9B9A3] dark:border-[#49382E] bg-[#FFFDF8] dark:bg-[#1B1410] px-4 py-5 sm:px-6 space-y-5">
                <RoasteryRoastCurveRuler
                  score={defGate.score}
                  heading="Skala Validasi Gejala Hara"
                  caption="Centang ciri yang terlihat di kebun sebelum menentukan dosis koreksi."
                />

                <div className="divide-y divide-dotted divide-[#DED2C0] dark:divide-[#342720]">
                  {activeDef.diagnosticChecklist.map((item) => (
                    <RoasteryChecklistRow
                      key={item.id}
                      label={item.label}
                      weight={item.weight}
                      checked={defCheckedIds.includes(item.id)}
                      onToggle={() => toggleCheck(defCheckedIds, setDefCheckedIds, item.id)}
                    />
                  ))}
                </div>

                {/* Hairline-divided 2-column dosage ledger (no nested rounded boxes) */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3 border-t border-[#EAE0D1] dark:border-[#342720] text-xs">
                  <div className="space-y-1">
                    <p className="font-mono text-[10px] font-bold tracking-wider uppercase text-[#8B5A3C] dark:text-[#E0A16A]">
                      Resep 01 · Tanah (Utama)
                    </p>
                    <p className="text-[#3F2E23] dark:text-[#E5D7C8] leading-relaxed">
                      {activeDef.soilCorrectionDose}
                    </p>
                  </div>
                  <div className="space-y-1 sm:border-l sm:border-dotted sm:border-[#D3C3AE] sm:dark:border-[#3E2F26] sm:pl-4">
                    <p className="font-mono text-[10px] font-bold tracking-wider uppercase text-[#8B5A3C] dark:text-[#E0A16A]">
                      Resep 02 · Foliar (Penolong)
                    </p>
                    <p className="text-[#3F2E23] dark:text-[#E5D7C8] leading-relaxed">
                      {activeDef.foliarCorrectionDose}
                    </p>
                  </div>
                </div>

                <div className="rounded-sm border border-[#DFBFA1] dark:border-[#7C3A1B] bg-[#F6E7D8]/50 dark:bg-[#2A1B13] overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setIsDefChemOpen((o) => !o)}
                    aria-expanded={isDefChemOpen}
                    className="w-full p-3 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-[#F6E7D8] dark:hover:bg-[#342218] transition-colors cursor-pointer"
                  >
                    <div className="min-w-0 flex-1">
                      <h3 className="font-display font-bold text-xs text-[#5C2D16] dark:text-[#E8B685] flex items-center gap-1.5">
                        <Droplets className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>Opsi Produk Kimiawi, Substitusi &amp; Takaran ({activeDef.symbol})</span>
                      </h3>
                      <p className="text-[11px] text-[#7B6251] dark:text-[#C5AE9B] mt-0.5">
                        {activeDef.chemicalOptions.length} pilihan pupuk &amp; merek · Tangki {tankSize} L
                      </p>
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#5C2D16] dark:text-[#E8B685] shrink-0">
                      {isDefChemOpen ? 'Tutup' : 'Buka'}
                      {isDefChemOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </span>
                  </button>

                  {isDefChemOpen && (
                    <div className="px-3 pb-3 space-y-3 border-t border-[#DFBFA1]/70 dark:border-[#5C2D16] pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-[11px] font-semibold text-[#5C2D16] dark:text-[#E8B685]">
                          Ukuran Tangki Semprot / Kocor:
                        </span>
                        <div className="flex flex-wrap items-center gap-1">
                          {([14, 16, 20] as const).map((vol) => (
                            <button
                              key={vol}
                              type="button"
                              onClick={() => {
                                setCustomTankMode(false);
                                setTankSize(vol);
                                setCustomTankDraft(String(vol));
                              }}
                              className={`px-2.5 py-1 rounded-sm text-xs font-mono font-bold ${
                                !customTankMode && tankSize === vol
                                  ? 'bg-[#5C2D16] dark:bg-[#E0A16A] text-[#FFFDF8] dark:text-[#1A110C]'
                                  : 'bg-[#FFFDF8] dark:bg-[#1E1612] border border-[#DED2C0] dark:border-[#3E2F26]'
                              }`}
                            >
                              {vol} L
                            </button>
                          ))}
                          <button
                            type="button"
                            onClick={() => setCustomTankMode(true)}
                            className={`px-2.5 py-1 rounded-sm text-xs font-bold ${
                              customTankMode
                                ? 'bg-[#5C2D16] dark:bg-[#E0A16A] text-[#FFFDF8] dark:text-[#1A110C]'
                                : 'bg-[#FFFDF8] dark:bg-[#1E1612] border border-[#DED2C0] dark:border-[#3E2F26]'
                            }`}
                          >
                            Manual
                          </button>
                          {customTankMode && (
                            <div className="inline-flex items-center gap-1 ml-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                aria-label="Volume tangki kocor/semprot manual (liter)"
                                value={customTankDraft}
                                onChange={(e) => {
                                  const draft = sanitizeDecimalDraft(e.target.value);
                                  setCustomTankDraft(draft);
                                  const parsed = parseFlexibleDecimal(draft);
                                  if (Number.isFinite(parsed) && parsed > 0) {
                                    setTankSize(Math.max(1, Math.min(5000, Number(parsed.toFixed(1)))));
                                  }
                                }}
                                placeholder="Mis. 25"
                                className="w-16 min-h-[28px] px-2 py-0.5 rounded-sm border border-[#A0522D] dark:border-[#E0A16A] bg-[#FFFDF8] dark:bg-[#140F0C] text-xs font-mono tabular-nums"
                              />
                              <span className="text-[11px] font-semibold">L</span>
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="p-2.5 rounded-sm bg-[#FFFDF8]/85 dark:bg-[#1E1612]/90 border border-[#DED2C0] dark:border-[#3E2F26] text-[11px] text-[#5B4638] dark:text-[#C5AE9B] space-y-0.5">
                        {FARMING_MEASURES_GUIDE.map((g) => (
                          <p key={g}>• {g}</p>
                        ))}
                      </div>
                      <div className="space-y-2.5">
                        {activeDef.chemicalOptions.map((prod) => renderChemicalProductCard(prod))}
                      </div>
                    </div>
                  )}
                </div>

                <p className="text-xs text-[#8A4212] dark:text-[#F0B87C] flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>{activeDef.cautionNote}</span>
                </p>

                <div className="flex justify-end border-t border-dotted border-[#D3C3AE] dark:border-[#3E2F26] pt-3">
                  <button
                    type="button"
                    onClick={() => void handleSaveDiagnosisLog('deficiency')}
                    className="min-h-[42px] px-4 py-2 rounded-sm bg-[#5C2D16] dark:bg-[#E0A16A] text-[#FFFDF8] dark:text-[#1A110C] text-xs font-bold hover:opacity-90 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" aria-hidden="true" />
                    Simpan Diagnosis Hara ke Field Log
                  </button>
                </div>
              </section>
            </div>
          </div>
        )}

        {subView === 'hara' && !isAtlas && !isRoastery && (
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
          <div className="lg:col-span-5 space-y-3 lg:sticky lg:top-20">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                  Kartu Gejala Defisiensi Hara ({filteredDefs.length})
                </h2>
                <select
                  aria-label="Filter zona daun kopi"
                  value={zoneFilterDef}
                  onChange={(e) => {
                    const nextZone = e.target.value as typeof zoneFilterDef;
                    setZoneFilterDef(nextZone);
                    const nextList =
                      nextZone === 'all'
                        ? COFFEE_DEFICIENCIES
                        : COFFEE_DEFICIENCIES.filter((d) => d.zone === nextZone);
                    if (nextList.length > 0 && !nextList.some((d) => d.id === selectedDefId)) {
                      setSelectedDefId(nextList[0].id);
                      setDefCheckedIds([]);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
                >
                  <option value="all">Semua Zona</option>
                  <option value="daun_tua">Daun Tua / Bawah</option>
                  <option value="daun_muda">Daun Muda / Pucuk</option>
                  <option value="pucuk_ranting">Pucuk &amp; Bunga</option>
                </select>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-1 gap-1.5">
                {filteredDefs.map((def) => (
                  <button
                    key={def.id}
                    type="button"
                    onClick={() => {
                      setSelectedDefId(def.id);
                      setDefCheckedIds([]);
                    }}
                    className={`w-full p-2 rounded-xl border text-left flex items-center gap-2.5 transition-colors ${
                      activeDef.id === def.id
                        ? 'border-[#1B4332] bg-emerald-50/50 dark:border-emerald-500 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="relative w-11 h-11 shrink-0">
                      <img
                        src={def.imageUrl}
                        alt={def.title}
                        loading="lazy"
                        className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                      />
                      <span
                        className="absolute -bottom-1 -right-1 w-5 h-5 rounded-md flex items-center justify-center text-white font-mono font-extrabold text-[10px] border border-white dark:border-slate-900"
                        style={{ backgroundColor: def.accentColor }}
                      >
                        {def.symbol}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-slate-900 dark:text-white truncate">{def.title}</p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{def.zoneLabel}</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {detailMode === 'profesional' && (
              <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1.5 text-xs">
                <h3 className="font-bold text-slate-900 dark:text-white">
                  Protokol Leaf Sampling Kopi (Daun Pasangan ke-3/4)
                </h3>
                <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
                  Ambil sampel pasangan daun ke-3 atau ke-4 dari ujung cabang plagiotrop (cabang berbuah) di 4 arah mata angin pada 20 pohon acak per blok, hindari daun terserang karat daun atau bercak.
                </p>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 border-b border-slate-200 dark:border-slate-800 pb-3 items-start">
              <div className="sm:col-span-7 space-y-1">
                <div className="flex items-center gap-2">
                  <span
                    className="w-6 h-6 rounded-md inline-flex items-center justify-center text-white font-mono font-extrabold text-xs shrink-0"
                    style={{ backgroundColor: activeDef.accentColor }}
                  >
                    {activeDef.symbol}
                  </span>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{activeDef.zoneLabel}</p>
                </div>
                <h2 className="text-lg font-extrabold text-slate-900 dark:text-white">{activeDef.title}</h2>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{activeDef.summary}</p>
              </div>

              {/* Nutrient Deficiency Visual Symptom Photo */}
              <div className="sm:col-span-5 space-y-1">
                <button
                  type="button"
                  onClick={() =>
                    setLightboxImage({
                      url: activeDef.imageUrl,
                      title: activeDef.title,
                      caption: activeDef.imageCaption,
                    })
                  }
                  className="group relative w-full rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 block text-left"
                >
                  <img
                    src={activeDef.imageUrl}
                    alt={activeDef.imageCaption}
                    className="w-full h-32 object-cover group-hover:scale-[1.02] transition-transform duration-200"
                  />
                  <span className="absolute bottom-2 right-2 px-2 py-1 rounded-md bg-black/65 text-white text-[10px] font-semibold flex items-center gap-1">
                    <Expand className="w-3 h-3" aria-hidden="true" />
                    Perbesar Foto
                  </span>
                </button>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{activeDef.imageCaption}</p>
              </div>
            </div>

            <div className="space-y-1">
              <h3 className="text-xs font-bold text-slate-800 dark:text-slate-200">Ciri Visual Utama:</h3>
              <ul className="list-disc pl-4 space-y-0.5 text-xs text-slate-600 dark:text-slate-300">
                {activeDef.visualCues.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">Checklist Validasi Gejala Hara</h3>
                <span className="font-mono text-xs font-bold text-[#1B4332] dark:text-emerald-300">
                  Skor: {defGate.score}%
                </span>
              </div>
              {activeDef.diagnosticChecklist.map((item) => (
                <label key={item.id} className="flex items-start gap-2.5 text-xs cursor-pointer">
                  <input
                    type="checkbox"
                    checked={defCheckedIds.includes(item.id)}
                    onChange={() => toggleCheck(defCheckedIds, setDefCheckedIds, item.id)}
                    className="mt-0.5 w-4 h-4 accent-[#1B4332]"
                  />
                  <span className="flex-1 text-slate-700 dark:text-slate-200">{item.label}</span>
                  <span className="font-mono text-[11px] text-slate-400">+{item.weight}%</span>
                </label>
              ))}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                <p className="font-bold text-slate-900 dark:text-white">Dosis Koreksi Tanah (Utama)</p>
                <p className="text-slate-600 dark:text-slate-300">{activeDef.soilCorrectionDose}</p>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 space-y-1">
                <p className="font-bold text-slate-900 dark:text-white">Pupuk Daun / Foliar (Penolong)</p>
                <p className="text-slate-600 dark:text-slate-300">{activeDef.foliarCorrectionDose}</p>
              </div>
            </div>

            {/* Chemical Product Options + Substitutes + Practical Measures for Deficiencies (Buka-Tutup) */}
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/40 dark:bg-emerald-950/20 overflow-hidden">
              <button
                type="button"
                onClick={() => setIsDefChemOpen((o) => !o)}
                aria-expanded={isDefChemOpen}
                className="w-full p-3.5 flex flex-wrap items-center justify-between gap-2 text-left hover:bg-emerald-100/40 dark:hover:bg-emerald-950/40 transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <h3 className="text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                    <Droplets className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Opsi Produk Kimiawi, Substitusi &amp; Takaran Praktis ({activeDef.symbol})</span>
                  </h3>
                  <p className="text-[11px] text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                    {activeDef.chemicalOptions.length} pilihan pupuk &amp; merek · Tangki {tankSize} L
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-900 dark:text-emerald-200 shrink-0">
                  {isDefChemOpen ? 'Tutup' : 'Buka'}
                  {isDefChemOpen ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                </span>
              </button>

              {isDefChemOpen && (
                <div className="px-3.5 pb-3.5 space-y-3 border-t border-emerald-200/70 dark:border-emerald-900/70 pt-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">
                      Ukuran Tangki Semprot / Kocor:
                    </span>
                    <div className="flex flex-wrap items-center gap-1">
                      {([14, 16, 20] as const).map((vol) => (
                        <button
                          key={vol}
                          type="button"
                          onClick={() => {
                            setCustomTankMode(false);
                            setTankSize(vol);
                            setCustomTankDraft(String(vol));
                          }}
                          className={`px-2.5 py-1 rounded-md text-xs font-mono font-bold ${
                            !customTankMode && tankSize === vol
                              ? 'bg-[#1B4332] text-white'
                              : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          {vol} L
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() => setCustomTankMode(true)}
                        className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                          customTankMode
                            ? 'bg-[#1B4332] text-white'
                            : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700'
                        }`}
                      >
                        Manual
                      </button>
                      {customTankMode && (
                        <div className="inline-flex items-center gap-1 ml-1">
                          <input
                            type="text"
                            inputMode="decimal"
                            aria-label="Volume tangki kocor/semprot manual (liter)"
                            value={customTankDraft}
                            onChange={(e) => {
                              const draft = sanitizeDecimalDraft(e.target.value);
                              setCustomTankDraft(draft);
                              const parsed = parseFlexibleDecimal(draft);
                              if (Number.isFinite(parsed) && parsed > 0) {
                                setTankSize(Math.max(1, Math.min(5000, Number(parsed.toFixed(1)))));
                              }
                            }}
                            placeholder="Mis. 25"
                            className="w-16 min-h-[28px] px-2 py-0.5 rounded-md border border-emerald-400 dark:border-emerald-700 bg-white dark:bg-slate-900 text-xs font-mono tabular-nums"
                          />
                          <span className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">L</span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-2.5 rounded-lg bg-white/80 dark:bg-slate-900/80 border border-emerald-200/80 dark:border-emerald-900 text-[11px] text-slate-600 dark:text-slate-300 space-y-0.5">
                    {FARMING_MEASURES_GUIDE.map((g) => (
                      <p key={g}>• {g}</p>
                    ))}
                  </div>

                  <div className="space-y-2.5">
                    {activeDef.chemicalOptions.map((prod) => renderChemicalProductCard(prod))}
                  </div>
                </div>
              )}
            </div>

            <p className="text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>{activeDef.cautionNote}</span>
            </p>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => void handleSaveDiagnosisLog('deficiency')}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] flex items-center gap-1.5"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Simpan Diagnosis Hara ke Field Log
              </button>
            </div>
          </div>
        </div>
        )}

        {/* PANEL 3: HOTSPOT OPT KRONIS (BARIS x POKOK) + EDIT & BLOK BARU */}
        {subView === 'hotspot' && (
        <section className="w-full rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white">
                Peta Hotspot OPT Kronis ({gridRows} Baris × {gridCols} Pokok) — {block.blockName}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ketuk sel Baris × Pokok untuk membuka editor rincian titik, atau aktifkan Mode Ketuk Cepat untuk putar status otomatis tanpa membuka editor.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setShowGridSizeEditor((v) => !v)}
                className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 whitespace-nowrap"
              >
                <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
                Edit Ukuran Peta
              </button>
              <button
                type="button"
                onClick={onOpenNewBlockModal}
                className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                Blok Peta Baru
              </button>
            </div>
          </div>

          {showGridSizeEditor && (
            <form
              onSubmit={handleSaveGridDimensions}
              className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 flex flex-wrap items-end gap-3 text-xs"
            >
              <div>
                <label htmlFor="hs-grid-rows" className="block text-[11px] font-semibold mb-1">
                  Jumlah Baris (4–100)
                </label>
                <input
                  id="hs-grid-rows"
                  type="number"
                  min={4}
                  max={100}
                  value={editRowsInput}
                  onChange={(e) => setEditRowsInput(e.target.value)}
                  className="w-28 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                />
              </div>
              <div>
                <label htmlFor="hs-grid-cols" className="block text-[11px] font-semibold mb-1">
                  Pokok per Baris (4–100)
                </label>
                <input
                  id="hs-grid-cols"
                  type="number"
                  min={4}
                  max={100}
                  value={editColsInput}
                  onChange={(e) => setEditColsInput(e.target.value)}
                  className="w-28 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 font-mono tabular-nums"
                />
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={savingGridSize}
                  className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#1B4332] text-white font-bold hover:bg-[#143326] disabled:opacity-60 flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" aria-hidden="true" />
                  {savingGridSize ? 'Menyimpan...' : 'Simpan Ukuran Peta'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGridSizeEditor(false)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold"
                >
                  Batal
                </button>
              </div>
            </form>
          )}

          {/* Default Marker Settings & Quick Tap Mode */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <SelectWithManual
                ariaLabel="Jenis OPT bawaan untuk penandaan titik"
                value={hotspotOptType}
                onChange={(v) => setHotspotOptType(v)}
                options={HOTSPOT_OPT_CHOICES.map((optLabel) => ({ value: optLabel, label: optLabel }))}
                manualPlaceholder="Contoh: Penggerek Batang Merah"
                maxLength={60}
                className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              />
              <select
                aria-label="Tingkat keparahan bawaan"
                value={hotspotSeverity}
                onChange={(e) => setHotspotSeverity(e.target.value as 'low' | 'medium' | 'high')}
                className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
              >
                <option value="low">Ringan</option>
                <option value="medium">Sedang</option>
                <option value="high">Berat</option>
              </select>
            </div>

            <label className="flex items-center gap-2 cursor-pointer text-xs font-semibold text-slate-700 dark:text-slate-200">
              <input
                type="checkbox"
                checked={quickTapMode}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setQuickTapMode(checked);
                  if (checked) setSelectedCell(null);
                }}
                className="w-4 h-4 accent-[#1B4332]"
              />
              <span>Mode Ketuk Cepat (Putar Status Otomatis)</span>
            </label>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-slate-600 dark:text-slate-300">
            <span>Merah: Aktif Menular ({effectiveHotspots.filter((h) => h.status === 'active').length})</span>
            <span>Kuning: Dalam Penanganan ({effectiveHotspots.filter((h) => h.status === 'handling').length})</span>
            <span>Hijau: Terkendali / Sanitasi ({effectiveHotspots.filter((h) => h.status === 'resolved').length})</span>
          </div>

          {(totalRowPages > 1 || totalColPages > 1) && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-[11px]">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={activeRowPage === 0}
                  onClick={() => setRowPage((p) => Math.max(0, p - 1))}
                  className="min-h-[30px] px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold disabled:opacity-40"
                >
                  Baris Sebelumnya
                </button>
                <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                  Baris {visibleRowStart}–{visibleRowEnd} / {gridRows}
                </span>
                <button
                  type="button"
                  disabled={activeRowPage >= totalRowPages - 1}
                  onClick={() => setRowPage((p) => Math.min(totalRowPages - 1, p + 1))}
                  className="min-h-[30px] px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold disabled:opacity-40"
                >
                  Baris Berikutnya
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={activeColPage === 0}
                  onClick={() => setColPage((p) => Math.max(0, p - 1))}
                  className="min-h-[30px] px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold disabled:opacity-40"
                >
                  ← Pokok
                </button>
                <span className="font-mono font-bold text-slate-700 dark:text-slate-200">
                  Pokok {visibleColStart}–{visibleColEnd} / {gridCols}
                </span>
                <button
                  type="button"
                  disabled={activeColPage >= totalColPages - 1}
                  onClick={() => setColPage((p) => Math.min(totalColPages - 1, p + 1))}
                  className="min-h-[30px] px-2 py-1 rounded border border-slate-300 dark:border-slate-700 font-semibold disabled:opacity-40"
                >
                  Pokok →
                </button>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            <div className="lg:col-span-7 overflow-x-auto pb-1">
              <div
                className="inline-grid gap-1"
                style={{ gridTemplateColumns: `40px repeat(${visibleColsCount}, 36px)` }}
              >
                <div />
                {Array.from({ length: visibleColsCount }, (_, t) => {
                  const colNum = visibleColStart + t;
                  return (
                    <div key={colNum} className="text-center text-[11px] font-mono text-slate-500">
                      P{colNum}
                    </div>
                  );
                })}
                {Array.from({ length: visibleRowEnd - visibleRowStart + 1 }, (_, r) => {
                  const rowIdx = visibleRowStart + r;
                  return (
                    <React.Fragment key={rowIdx}>
                      <div className="flex items-center text-[11px] font-mono font-bold text-slate-500">
                        B{rowIdx}
                      </div>
                      {Array.from({ length: visibleColsCount }, (_, t) => {
                        const treeIdx = visibleColStart + t;
                        const found = findEffectiveHotspot(rowIdx, treeIdx);
                        const isSelected = selectedCell?.row === rowIdx && selectedCell?.tree === treeIdx;
                        return (
                          <button
                            key={`${rowIdx}-${treeIdx}`}
                            type="button"
                            onClick={() => void handleCellClick(rowIdx, treeIdx)}
                            aria-label={`Baris ${rowIdx} Pokok ${treeIdx}${found ? `: ${found.optType} (${found.status})` : ': Sehat'}`}
                            className={`h-9 rounded-lg border text-[10px] font-mono font-bold transition-colors ${
                              found?.status === 'active'
                                ? 'bg-red-600 text-white border-red-700'
                                : found?.status === 'handling'
                                  ? 'bg-amber-500 text-white border-amber-600'
                                  : found?.status === 'resolved'
                                    ? 'bg-emerald-600 text-white border-emerald-700'
                                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-400 hover:border-[#1B4332]'
                            } ${isSelected ? 'ring-2 ring-offset-1 ring-[#1B4332]' : ''}`}
                          >
                            {found ? found.optType.slice(0, 3).toUpperCase() : '·'}
                          </button>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-xs font-bold text-slate-900 dark:text-white">
                  Daftar Titik Hotspot Blok ({effectiveHotspots.length})
                </h3>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">Klik untuk edit</span>
              </div>
              {effectiveHotspots.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-2">
                  Belum ada titik OPT ditandai pada blok ini. Ketuk sel peta untuk menandai titik.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[300px] overflow-y-auto pr-1">
                  {effectiveHotspots.map((hs) => (
                    <button
                      key={hs.id}
                      type="button"
                      onClick={() => {
                        setRowPage(Math.floor((hs.rowIndex - 1) / HOTSPOT_ROWS_PER_PAGE));
                        setColPage(Math.floor((hs.treeIndex - 1) / HOTSPOT_COLS_PER_PAGE));
                        setQuickTapMode(false);
                        setSelectedCell({ row: hs.rowIndex, tree: hs.treeIndex });
                        syncCellEditorDraft(hs.rowIndex, hs.treeIndex);
                      }}
                      className={`w-full py-2 px-2 rounded-lg text-left flex items-center justify-between gap-2 text-xs hover:bg-white dark:hover:bg-slate-900 transition-colors ${
                        selectedCell?.row === hs.rowIndex && selectedCell?.tree === hs.treeIndex
                          ? 'bg-white dark:bg-slate-900 ring-1 ring-[#1B4332]'
                          : ''
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 dark:text-white truncate">
                          B{hs.rowIndex} · P{hs.treeIndex} — {hs.optType}
                        </p>
                        {hs.notes && (
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">{hs.notes}</p>
                        )}
                      </div>
                      <span
                        className={`text-[11px] font-bold shrink-0 ${
                          hs.status === 'active'
                            ? 'text-red-600 dark:text-rose-400'
                            : hs.status === 'handling'
                              ? 'text-amber-600 dark:text-amber-400'
                              : 'text-emerald-700 dark:text-emerald-400'
                        }`}
                      >
                        {hs.status === 'active' ? 'Aktif' : hs.status === 'handling' ? 'Ditangani' : 'Terkendali'}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Interactive Selected Cell Editor Panel */}
          {selectedCell && (
            <form
              ref={cellEditorRef}
              onSubmit={handleSaveSelectedCell}
              className="scroll-mb-28 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Pencil className="w-3.5 h-3.5 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
                  {selectedCellHotspot
                    ? `Edit Titik Hotspot — Baris ${selectedCell.row} · Pokok ${selectedCell.tree}`
                    : `Tandai Titik Baru — Baris ${selectedCell.row} · Pokok ${selectedCell.tree}`}
                </p>
                <button
                  type="button"
                  onClick={() => setSelectedCell(null)}
                  className="text-slate-500 hover:text-slate-800 dark:hover:text-white text-[11px] font-semibold"
                >
                  Tutup Panel
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="cell-opt" className="block text-[11px] font-semibold mb-1">Jenis OPT</label>
                  <SelectWithManual
                    id="cell-opt"
                    value={cellOptType}
                    onChange={(v) => setCellOptType(v)}
                    options={HOTSPOT_OPT_CHOICES.map((optLabel) => ({ value: optLabel, label: optLabel }))}
                    manualPlaceholder="Contoh: Penggerek Batang Merah"
                    maxLength={60}
                    required
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  />
                </div>
                <div>
                  <label htmlFor="cell-status" className="block text-[11px] font-semibold mb-1">Status Penanganan</label>
                  <select
                    id="cell-status"
                    value={cellStatus}
                    onChange={(e) => setCellStatus(e.target.value as HotspotTree['status'])}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="active">Aktif Menular (Merah)</option>
                    <option value="handling">Dalam Penanganan (Kuning)</option>
                    <option value="resolved">Terkendali / Sanitasi (Hijau)</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="cell-sev" className="block text-[11px] font-semibold mb-1">Tingkat Keparahan</label>
                  <select
                    id="cell-sev"
                    value={cellSeverity}
                    onChange={(e) => setCellSeverity(e.target.value as HotspotTree['severity'])}
                    className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                  >
                    <option value="low">Ringan</option>
                    <option value="medium">Sedang</option>
                    <option value="high">Berat</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="cell-notes" className="block text-[11px] font-semibold mb-1">Catatan Pohon / Tindakan</label>
                <input
                  id="cell-notes"
                  type="text"
                  maxLength={300}
                  value={cellNotes}
                  onChange={(e) => setCellNotes(e.target.value)}
                  placeholder="Contoh: Sudah dipangkas & semprot Nordox 2 g/L"
                  className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 pb-2">
                {selectedCellHotspot && onDeleteHotspot ? (
                  <button
                    type="button"
                    onClick={() =>
                      setPendingDeleteItem({
                        kind: 'hotspot',
                        id: selectedCellHotspot.id,
                        title: 'Hapus Titik Hotspot?',
                        description: `Penanda hotspot Baris ${selectedCellHotspot.rowIndex} Pohon ${selectedCellHotspot.treeIndex} (${selectedCellHotspot.optType}) akan dihapus permanen dari peta blok.`,
                      })
                    }
                    className="min-h-[40px] px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 font-semibold flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Hapus Titik Hotspot
                  </button>
                ) : (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Sel belum memiliki catatan OPT aktif.
                  </span>
                )}
                <button
                  type="submit"
                  disabled={savingCell}
                  className="min-h-[42px] px-4 py-2 rounded-lg bg-[#1B4332] text-white font-bold hover:bg-[#143326] disabled:opacity-60 flex items-center gap-1.5"
                >
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  {savingCell
                    ? 'Menyimpan...'
                    : selectedCellHotspot
                      ? 'Simpan Perubahan Titik'
                      : 'Tandai Titik Hotspot'}
                </button>
              </div>
            </form>
          )}
        </section>
        )}
      </div>

      {/* Riwayat Field Log Blok (Compact & Bounded for Mobile) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-2.5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-snug">
            Riwayat Field Log Blok — {block.blockName}{' '}
            <span className="font-mono font-normal text-xs text-slate-500 dark:text-slate-400">
              ({sortedFieldLogs.length}/{fieldLogs.length})
            </span>
          </h2>
          <div className="grid grid-cols-3 sm:flex sm:flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'Semua' },
                { id: 'active', label: 'Aktif' },
                { id: 'resolved', label: 'Terkendali' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={fieldLogStatusFilter === opt.id}
                onClick={() => {
                  setFieldLogStatusFilter(opt.id);
                  setShowAllFieldLogs(false);
                }}
                className={`min-h-[34px] px-2.5 py-1 rounded-lg border text-xs font-semibold text-center whitespace-nowrap ${
                  fieldLogStatusFilter === opt.id
                    ? 'border-[#1B4332] bg-[#1B4332] text-white dark:border-emerald-500 dark:bg-emerald-600'
                    : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {opt.label}
              </button>
            ))}
            <button
              type="button"
              onClick={handleExportFieldLogXlsx}
              disabled={sortedFieldLogs.length === 0}
              className={`min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1 whitespace-nowrap disabled:opacity-50 ${
                sortedFieldLogs.length > 6 ? 'col-span-2 sm:col-auto' : 'col-span-3 sm:col-auto'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              Excel (.xlsx)
            </button>
            {sortedFieldLogs.length > 6 && (
              <button
                type="button"
                onClick={() => setShowAllFieldLogs((v) => !v)}
                className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold whitespace-nowrap col-span-1 sm:col-auto"
              >
                {showAllFieldLogs ? 'Ringkas' : `Semua (${sortedFieldLogs.length})`}
              </button>
            )}
          </div>
        </div>
        <div className="relative no-print">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
          <input
            type="search"
            aria-label="Cari riwayat field log"
            value={fieldLogSearch}
            onChange={(e) => {
              setFieldLogSearch(e.target.value);
              setShowAllFieldLogs(false);
            }}
            placeholder="Cari target OPT/hara, tindakan, atau catatan..."
            className="w-full min-h-[36px] pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-xs"
          />
        </div>
        {sortedFieldLogs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {fieldLogs.length === 0
              ? 'Belum ada laporan pemeriksaan Dokter Kopi pada blok ini.'
              : fieldLogSearch.trim()
                ? `Tidak ada laporan Field Log yang cocok dengan "${fieldLogSearch.trim()}".`
                : 'Tidak ada laporan Field Log pada filter status yang dipilih.'}
          </p>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[300px] overflow-y-auto pr-0.5">
            {displayedFieldLogs.map((log) => {
              const isExpanded = expandedFieldLogId === log.id;
              return (
                <div key={log.id} className="py-2 sm:py-2.5 text-xs space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setExpandedFieldLogId(isExpanded ? null : log.id)}
                      aria-expanded={isExpanded}
                      className="min-w-0 flex-1 text-left group"
                    >
                      <p className="font-bold text-slate-900 dark:text-white leading-tight truncate group-hover:text-[#1B4332] dark:group-hover:text-emerald-300">
                        {log.targetName}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400 leading-tight mt-0.5">
                        {formatShortDate(log.date)} · Bukti {log.evidenceScore}%
                        {log.affectedTreesCount ? ` · ${log.affectedTreesCount} pohon` : ''}
                      </p>
                    </button>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => void handleToggleFieldLogStatus(log)}
                        aria-label={log.status === 'resolved' ? `Sudah terkendali: ${log.targetName}` : `Tandai sudah dicek: ${log.targetName}`}
                        className={`min-h-[30px] sm:min-h-[34px] px-2 sm:px-2.5 py-1 rounded-lg border text-[11px] sm:text-xs font-semibold flex items-center gap-1 whitespace-nowrap ${
                          log.status === 'resolved'
                            ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                            : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                        }`}
                      >
                        <CheckCircle2 className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          {log.status === 'resolved' ? (
                            <>
                              <span className="hidden sm:inline">Sudah </span>Terkendali
                            </>
                          ) : (
                            <>
                              <span className="hidden sm:inline">Tandai Sudah Dicek</span>
                              <span className="sm:hidden">Cek</span>
                            </>
                          )}
                        </span>
                      </button>
                      {onDeleteFieldLog && (
                        <button
                          type="button"
                          onClick={() =>
                            setPendingDeleteItem({
                              kind: 'fieldLog',
                              id: log.id,
                              title: 'Hapus Laporan Field Log?',
                              description: `Laporan "${log.targetName}" (${formatShortDate(log.date)}) akan dihapus permanen dari riwayat pemeriksaan blok.`,
                            })
                          }
                          aria-label={`Hapus laporan ${log.targetName}`}
                          className="min-h-[30px] min-w-[30px] sm:min-h-[34px] sm:min-w-[34px] flex items-center justify-center rounded-lg text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                  {(log.actionTaken || log.notes) && (
                    <button
                      type="button"
                      onClick={() => setExpandedFieldLogId(isExpanded ? null : log.id)}
                      className="block w-full text-left"
                    >
                      {log.actionTaken && (
                        <p className={`text-[11px] sm:text-xs text-slate-600 dark:text-slate-300 leading-snug ${isExpanded ? '' : 'line-clamp-1 sm:line-clamp-2'}`}>
                          {log.actionTaken}
                        </p>
                      )}
                      {log.notes && (
                        <p className={`text-[11px] text-slate-500 dark:text-slate-400 leading-snug mt-0.5 ${isExpanded ? '' : 'hidden sm:block sm:line-clamp-1'}`}>
                          {log.notes}
                        </p>
                      )}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Lightbox Modal for Reference Symptom Images */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={lightboxImage.title}
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/75 p-3 sm:p-4 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xl my-auto max-h-[92dvh] overflow-y-auto rounded-2xl border border-slate-700 bg-white dark:bg-slate-900 shadow-2xl"
          >
            <div className="px-4 py-3 flex items-center justify-between gap-2 border-b border-slate-200 dark:border-slate-800">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{lightboxImage.title}</p>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                aria-label="Tutup pratinjau foto"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src={lightboxImage.url}
              alt={lightboxImage.caption}
              className="w-full max-h-[65vh] object-contain bg-slate-950"
            />
            <p className="p-3.5 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              {lightboxImage.caption}
            </p>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={pendingDeleteItem !== null}
        title={pendingDeleteItem?.title || ''}
        description={pendingDeleteItem?.description || ''}
        confirmLabel="Ya, Hapus"
        tone="danger"
        busy={deletingItem}
        onCancel={() => {
          if (!deletingItem) setPendingDeleteItem(null);
        }}
        onConfirm={() => void handleConfirmDeleteItem()}
      />
    </div>
  );
};
