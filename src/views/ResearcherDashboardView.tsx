import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCheck,
  CheckCircle2,
  FileDown,
  FileSpreadsheet,
  Megaphone,
  Pencil,
  Plus,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { PdfApprovalModal } from '../components/PdfApprovalModal';
import { SelectWithManual } from '../components/SelectWithManual';
import {
  MONTH_FULL_ID,
  buildResearchBenchmark,
  evaluateMemberDues,
  validateAnnouncementInput,
  validateCoopSettingsInput,
  validateDueNote,
} from '../domain/coopAnalyticsEngine';
import { buildResearcherPdfModel, type ReportApprovalOptions } from '../domain/pdfReportData';
import {
  buildResearchDatasetCsv,
  buildResearchDatasetRows,
  buildResearchDatasetXlsxSheets,
} from '../domain/researchDatasetEngine';
import { generateResearcherReportPdf } from '../lib/pdfGenerator';
import { getCultivarById } from '../domain/coffeeCultivars';
import { canManageMemberRole } from '../domain/researcherAccess';
import { downloadTextFile, formatIdr, formatNumber } from '../utils/formatters';
import { buildBenchmarkXlsxSheets, buildDuesXlsxSheet, downloadXlsxWorkbook } from '../utils/xlsxExport';
import { parseFlexibleDecimal, sanitizeDecimalDraft } from '../utils/numberInput';
import type {
  CashbookEntry,
  CoffeeBlock,
  CoffeeSpecies,
  CoopAnnouncement,
  CoopDueRecord,
  CoopSettings,
  FertilizationLog,
  FieldLog,
  HarvestLog,
  PostHarvestLog,
  UserProfile,
  UserRole,
} from '../types/coffee';

export interface SyncedResearchSnapshot {
  coopSettings: CoopSettings;
  members: UserProfile[];
  blocks: CoffeeBlock[];
  harvestsByBlock: Record<string, HarvestLog[]>;
  cashbookByBlock: Record<string, CashbookEntry[]>;
  fieldLogsByBlock: Record<string, FieldLog[]>;
  dues: CoopDueRecord[];
  announcements: CoopAnnouncement[];
}

interface ResearcherDashboardViewProps {
  currentUserUid: string;
  coopSettings: CoopSettings;
  members: UserProfile[];
  blocks: CoffeeBlock[];
  harvestsByBlock: Record<string, HarvestLog[]>;
  cashbookByBlock: Record<string, CashbookEntry[]>;
  fieldLogsByBlock: Record<string, FieldLog[]>;
  fertilizationsByBlock?: Record<string, FertilizationLog[]>;
  postHarvestLogsByBlock?: Record<string, PostHarvestLog[]>;
  dues: CoopDueRecord[];
  announcements: CoopAnnouncement[];
  researchDataLoading?: boolean;
  onRefreshResearchData?: () => void;
  onSyncResearchForPdf?: () => Promise<SyncedResearchSnapshot | null>;
  onSyncResearchForDataset?: () => Promise<{
    fertilizationsByBlock: Record<string, FertilizationLog[]>;
    postHarvestLogsByBlock: Record<string, PostHarvestLog[]>;
  } | null>;
  onApproveMember: (uid: string, status: UserProfile['approvalStatus'], rejectionReason?: string) => Promise<void>;
  onChangeMemberRole?: (member: UserProfile, nextRole: UserRole) => Promise<void>;
  onToggleDueCell: (memberUid: string, year: number, month: number, nextPaid: boolean) => Promise<void>;
  onSaveDueRecord?: (
    memberUid: string,
    year: number,
    month: number,
    status: CoopDueRecord['status'],
    note?: string
  ) => Promise<void>;
  onBulkMarkDuesPaid?: (memberUid: string, year: number) => Promise<void>;
  onSaveAnnouncement: (ann: CoopAnnouncement, isNew: boolean) => Promise<void>;
  onDeleteAnnouncement: (id: string) => Promise<void>;
  onSaveCoopSettings?: (settings: CoopSettings) => Promise<void>;
  onOpenBlock: (blockId: string) => void;
}

export const ResearcherDashboardView: React.FC<ResearcherDashboardViewProps> = ({
  currentUserUid,
  coopSettings,
  members,
  blocks,
  harvestsByBlock,
  cashbookByBlock,
  fieldLogsByBlock,
  fertilizationsByBlock = {},
  postHarvestLogsByBlock = {},
  dues,
  announcements,
  researchDataLoading = false,
  onRefreshResearchData,
  onSyncResearchForPdf,
  onSyncResearchForDataset,
  onApproveMember,
  onChangeMemberRole,
  onToggleDueCell,
  onSaveDueRecord,
  onBulkMarkDuesPaid,
  onSaveAnnouncement,
  onDeleteAnnouncement,
  onSaveCoopSettings,
  onOpenBlock,
}) => {
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;

  // Member Verification filter & pagination
  const [memberStatusFilter, setMemberStatusFilter] = useState<'all' | UserProfile['approvalStatus']>('all');
  const [memberSearch, setMemberSearch] = useState('');
  const [showAllMembers, setShowAllMembers] = useState(false);
  const [updatingRoleUid, setUpdatingRoleUid] = useState<string | null>(null);
  const [pendingAction, setPendingAction] = useState<
    | {
        kind: 'deleteAnnouncement';
        id: string;
        title: string;
        description: string;
        confirmLabel: string;
        tone: 'danger';
      }
    | {
        kind: 'memberStatus';
        uid: string;
        status: 'rejected' | 'suspended';
        reason: string;
        title: string;
        description: string;
        confirmLabel: string;
        tone: 'danger' | 'warning';
      }
    | null
  >(null);
  const [executingAction, setExecutingAction] = useState(false);

  // Dues Matrix multi-year & filter
  const [duesYear, setDuesYear] = useState<number>(currentYear);
  const [duesSearch, setDuesSearch] = useState('');
  const [duesStatusFilter, setDuesStatusFilter] = useState<'all' | 'arrears' | 'paid_full'>('all');
  const [showAllDuesRows, setShowAllDuesRows] = useState(false);

  // Benchmark multi-year & filter
  const [speciesFilter, setSpeciesFilter] = useState<'all' | CoffeeSpecies>('all');
  const [benchmarkYear, setBenchmarkYear] = useState<number | 'all'>('all');
  const [benchmarkSearch, setBenchmarkSearch] = useState('');
  const [showAllBenchmark, setShowAllBenchmark] = useState(false);

  // OPT cases cross-village filter & pagination
  const [optSearch, setOptSearch] = useState('');
  const [optSeverityFilter, setOptSeverityFilter] = useState<'all' | 'high' | 'other'>('all');
  const [showAllOptCases, setShowAllOptCases] = useState(false);

  // Announcement modal (create & edit)
  const [showAnnModal, setShowAnnModal] = useState(false);
  const [editingAnn, setEditingAnn] = useState<CoopAnnouncement | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annCat, setAnnCat] = useState<CoopAnnouncement['category']>('jadwal');
  const [annDate, setAnnDate] = useState('');
  const [annLocation, setAnnLocation] = useState('');
  const [annTargetGroup, setAnnTargetGroup] = useState('Semua Poktan');
  const [annError, setAnnError] = useState<string | null>(null);
  const [savingAnn, setSavingAnn] = useState(false);

  // Cooperative Settings modal
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [settingsName, setSettingsName] = useState(coopSettings.coopName);
  const [settingsAmount, setSettingsAmount] = useState(String(coopSettings.defaultMonthlyAmountIdr));
  const [settingsDueDay, setSettingsDueDay] = useState(String(coopSettings.dueDayOfMonth));
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Due cell edit modal (status: paid / unpaid / waived + note)
  const [editingDue, setEditingDue] = useState<{
    memberUid: string;
    memberName: string;
    year: number;
    month: number;
    monthLabel: string;
    status: CoopDueRecord['status'];
    note: string;
  } | null>(null);
  const [dueEditError, setDueEditError] = useState<string | null>(null);
  const [savingDueEdit, setSavingDueEdit] = useState(false);
  const [bulkMarkingUid, setBulkMarkingUid] = useState<string | null>(null);

  // PDF Report & Optional Approval Modal
  const [showPdfApproval, setShowPdfApproval] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [exportingDataset, setExportingDataset] = useState(false);

  useEffect(() => {
    if (!showAnnModal && !showSettingsModal && !editingDue) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (!savingAnn) setShowAnnModal(false);
        if (!savingSettings) setShowSettingsModal(false);
        if (!savingDueEdit) setEditingDue(null);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [showAnnModal, showSettingsModal, editingDue, savingAnn, savingSettings, savingDueEdit]);

  const targetGroupOptions = useMemo(() => {
    const groups = new Set<string>(['Semua Poktan']);
    for (const m of members) {
      if (m.farmerGroup?.trim()) groups.add(m.farmerGroup.trim());
    }
    return Array.from(groups).map((g) => ({ value: g, label: g }));
  }, [members]);

  const openNewAnnModal = () => {
    setEditingAnn(null);
    setAnnTitle('');
    setAnnBody('');
    setAnnCat('jadwal');
    setAnnDate('');
    setAnnLocation('');
    setAnnTargetGroup('Semua Poktan');
    setAnnError(null);
    setShowAnnModal(true);
  };

  const openEditAnnModal = (a: CoopAnnouncement) => {
    setEditingAnn(a);
    setAnnTitle(a.title);
    setAnnBody(a.body);
    setAnnCat(a.category);
    setAnnDate(a.eventDate || '');
    setAnnLocation(a.location || '');
    setAnnTargetGroup(a.targetGroup || 'Semua Poktan');
    setAnnError(null);
    setShowAnnModal(true);
  };

  const openCoopSettingsModal = () => {
    setSettingsName(coopSettings.coopName);
    setSettingsAmount(String(coopSettings.defaultMonthlyAmountIdr));
    setSettingsDueDay(String(coopSettings.dueDayOfMonth));
    setSettingsError(null);
    setShowSettingsModal(true);
  };

  const availableDuesYears = useMemo(() => {
    const yrs = new Set<number>([currentYear, currentYear - 1]);
    for (const d of dues) yrs.add(d.year);
    return Array.from(yrs).sort((a, b) => b - a);
  }, [dues, currentYear]);

  const availableDataYears = useMemo(() => {
    const yrs = new Set<number>([currentYear]);
    for (const list of Object.values(harvestsByBlock) as HarvestLog[][]) {
      for (const h of list) {
        const y = Number(h.date?.slice(0, 4));
        if (Number.isFinite(y) && y >= 2000) yrs.add(y);
      }
    }
    for (const list of Object.values(cashbookByBlock) as CashbookEntry[][]) {
      for (const c of list) {
        const y = Number(c.date?.slice(0, 4));
        if (Number.isFinite(y) && y >= 2000) yrs.add(y);
      }
    }
    return Array.from(yrs).sort((a, b) => b - a);
  }, [harvestsByBlock, cashbookByBlock, currentYear]);

  const filteredMembers = useMemo(() => {
    const q = memberSearch.trim().toLowerCase();
    return members
      .filter((m) => (memberStatusFilter === 'all' ? true : m.approvalStatus === memberStatusFilter))
      .filter((m) =>
        !q
          ? true
          : `${m.fullName || m.displayName} ${m.email} ${m.villageName || ''} ${m.farmerGroup || ''}`
              .toLowerCase()
              .includes(q)
      );
  }, [members, memberStatusFilter, memberSearch]);

  const displayedMembers = showAllMembers ? filteredMembers : filteredMembers.slice(0, 8);

  const farmerDuesRows = useMemo(() => {
    const q = duesSearch.trim().toLowerCase();
    return members
      .filter((m) => m.role !== 'researcher_admin')
      .filter((m) =>
        !q
          ? true
          : `${m.fullName || m.displayName} ${m.villageName || ''} ${m.farmerGroup || ''}`.toLowerCase().includes(q)
      )
      .map((m) => ({
        member: m,
        evalRes: evaluateMemberDues(
          m.uid,
          dues,
          duesYear,
          coopSettings.defaultMonthlyAmountIdr,
          currentYear,
          currentMonth
        ),
      }))
      .filter((row) => {
        if (duesStatusFilter === 'arrears') return row.evalRes.isArrears;
        if (duesStatusFilter === 'paid_full') return !row.evalRes.isArrears;
        return true;
      });
  }, [members, duesSearch, dues, duesYear, coopSettings.defaultMonthlyAmountIdr, currentYear, currentMonth, duesStatusFilter]);

  const displayedDuesRows = showAllDuesRows ? farmerDuesRows : farmerDuesRows.slice(0, 10);

  const memberArrearsMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const m of members) {
      if (m.role === 'researcher_admin') continue;
      const evalRes = evaluateMemberDues(
        m.uid,
        dues,
        currentYear,
        coopSettings.defaultMonthlyAmountIdr,
        currentYear,
        currentMonth
      );
      map.set(m.uid, evalRes.overdueMonths.length);
    }
    return map;
  }, [members, dues, coopSettings.defaultMonthlyAmountIdr, currentYear, currentMonth]);

  const filteredBlocks =
    speciesFilter === 'all' ? blocks : blocks.filter((b) => b.species === speciesFilter);

  const benchmark = useMemo(
    () =>
      buildResearchBenchmark(
        filteredBlocks,
        harvestsByBlock,
        cashbookByBlock,
        fieldLogsByBlock,
        benchmarkYear
      ),
    [filteredBlocks, harvestsByBlock, cashbookByBlock, fieldLogsByBlock, benchmarkYear]
  );

  const searchedBenchmarkRows = useMemo(() => {
    const q = benchmarkSearch.trim().toLowerCase();
    if (!q) return benchmark.rows;
    return benchmark.rows.filter((r) =>
      `${r.block.blockName} ${r.block.farmerName} ${r.block.villageName || ''} ${r.block.farmerGroup || ''}`
        .toLowerCase()
        .includes(q)
    );
  }, [benchmark.rows, benchmarkSearch]);

  const displayedBenchmarkRows = showAllBenchmark ? searchedBenchmarkRows : searchedBenchmarkRows.slice(0, 8);

  const handleExportBenchmarkXlsx = () => {
    const sheets = buildBenchmarkXlsxSheets(searchedBenchmarkRows, benchmark.treatmentSummary);
    const suffix = benchmarkYear === 'all' ? 'semua_tahun' : String(benchmarkYear);
    downloadXlsxWorkbook(`benchmark_riset_kopi_${suffix}.xlsx`, sheets);
  };

  const handleExportResearchDataset = async (format: 'xlsx' | 'csv') => {
    setExportingDataset(true);
    try {
      const extras = onSyncResearchForDataset ? await onSyncResearchForDataset() : null;
      const rows = buildResearchDatasetRows({
        blocks: filteredBlocks,
        fertilizationsByBlock: extras?.fertilizationsByBlock || fertilizationsByBlock,
        harvestsByBlock,
        cashbookByBlock,
        fieldLogsByBlock,
        postHarvestLogsByBlock: extras?.postHarvestLogsByBlock || postHarvestLogsByBlock,
        yearFilter: benchmarkYear,
      });
      const suffix = benchmarkYear === 'all' ? 'semua_tahun' : String(benchmarkYear);
      if (format === 'xlsx') {
        const sheets = buildResearchDatasetXlsxSheets(rows);
        downloadXlsxWorkbook(`dataset_riset_kopi_${suffix}.xlsx`, sheets);
      } else {
        const csv = buildResearchDatasetCsv(rows);
        downloadTextFile(`dataset_riset_kopi_spss_r_${suffix}.csv`, csv, 'text/csv;charset=utf-8');
      }
    } finally {
      setExportingDataset(false);
    }
  };

  const handleConfirmAdminAction = async () => {
    if (!pendingAction) return;
    setExecutingAction(true);
    try {
      if (pendingAction.kind === 'deleteAnnouncement') {
        await onDeleteAnnouncement(pendingAction.id);
      } else {
        const cleanReason = pendingAction.reason.trim().slice(0, 300);
        await onApproveMember(pendingAction.uid, pendingAction.status, cleanReason);
      }
      setPendingAction(null);
    } finally {
      setExecutingAction(false);
    }
  };

  const criticalOptLogs = useMemo(() => {
    const q = optSearch.trim().toLowerCase();
    return Object.entries(fieldLogsByBlock)
      .flatMap(([blockId, logs]) => {
        const blk = blocks.find((b) => b.id === blockId);
        return logs
          .filter((l) => l.status !== 'resolved' && l.category === 'opt')
          .map((l) => ({
            ...l,
            blockName: blk?.blockName || blockId,
            villageName: blk?.villageName || '',
          }));
      })
      .filter((c) => {
        if (optSeverityFilter === 'high') return c.severity === 'high' || c.evidenceScore >= 75;
        if (optSeverityFilter === 'other') return c.severity !== 'high' && c.evidenceScore < 75;
        return true;
      })
      .filter((c) =>
        !q
          ? true
          : `${c.targetName} ${c.blockName} ${c.villageName} ${c.actionTaken || ''}`.toLowerCase().includes(q)
      )
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [fieldLogsByBlock, blocks, optSearch, optSeverityFilter]);

  const displayedOptLogs = showAllOptCases ? criticalOptLogs : criticalOptLogs.slice(0, 6);

  const handlePublishAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setAnnError(null);
    const check = validateAnnouncementInput({
      title: annTitle,
      body: annBody,
      category: annCat,
      eventDate: annDate,
      location: annLocation,
      targetGroup: annTargetGroup,
    });
    if (!check.ok || !check.sanitized) {
      setAnnError(check.error || 'Data pengumuman belum valid.');
      return;
    }
    const isNew = !editingAnn;
    setSavingAnn(true);
    try {
      await onSaveAnnouncement(
        {
          id: editingAnn?.id || `ann_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          title: check.sanitized.title,
          body: check.sanitized.body,
          category: check.sanitized.category as CoopAnnouncement['category'],
          ...(check.sanitized.eventDate ? { eventDate: check.sanitized.eventDate } : {}),
          ...(check.sanitized.location ? { location: check.sanitized.location } : {}),
          ...(check.sanitized.targetGroup ? { targetGroup: check.sanitized.targetGroup } : {}),
          authorUid: editingAnn?.authorUid || currentUserUid,
        },
        isNew
      );
      setEditingAnn(null);
      setShowAnnModal(false);
    } catch (err) {
      setAnnError(err instanceof Error ? err.message : 'Gagal menyimpan pengumuman.');
    } finally {
      setSavingAnn(false);
    }
  };

  const handleSaveSettingsSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSaveCoopSettings) return;
    setSettingsError(null);
    const parsedAmount = parseFlexibleDecimal(settingsAmount);
    const parsedDueDay = Number(settingsDueDay);
    const check = validateCoopSettingsInput({
      coopName: settingsName,
      defaultMonthlyAmountIdr: parsedAmount,
      dueDayOfMonth: parsedDueDay,
    });
    if (!check.ok || !check.sanitized) {
      setSettingsError(check.error || 'Pengaturan koperasi belum valid.');
      return;
    }
    setSavingSettings(true);
    try {
      await onSaveCoopSettings({
        ...coopSettings,
        id: coopSettings.id || 'default',
        ...check.sanitized,
      });
      setShowSettingsModal(false);
    } catch (err) {
      setSettingsError(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan koperasi.');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleDownloadResearchPdf = async (approval: ReportApprovalOptions) => {
    setGeneratingPdf(true);
    try {
      const synced = onSyncResearchForPdf ? await onSyncResearchForPdf() : null;
      const src = synced || {
        coopSettings,
        members,
        blocks,
        harvestsByBlock,
        cashbookByBlock,
        fieldLogsByBlock,
        dues,
        announcements,
      };
      const model = buildResearcherPdfModel({
        ...src,
        benchmarkYear,
        speciesFilter,
        duesYear,
        currentYear,
        currentMonth,
      });
      await generateResearcherReportPdf(model, approval);
      setShowPdfApproval(false);
    } finally {
      setGeneratingPdf(false);
    }
  };

  const handleSaveDueEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDue) return;
    setDueEditError(null);
    const check = validateDueNote(editingDue.note);
    if (!check.ok) {
      setDueEditError(check.error || 'Catatan iuran tidak valid.');
      return;
    }
    setSavingDueEdit(true);
    try {
      if (onSaveDueRecord) {
        await onSaveDueRecord(
          editingDue.memberUid,
          editingDue.year,
          editingDue.month,
          editingDue.status,
          check.sanitized
        );
      } else {
        await onToggleDueCell(editingDue.memberUid, editingDue.year, editingDue.month, editingDue.status === 'paid');
      }
      setEditingDue(null);
    } catch (err) {
      setDueEditError(err instanceof Error ? err.message : 'Gagal menyimpan status iuran.');
    } finally {
      setSavingDueEdit(false);
    }
  };

  const handleBulkMarkPaid = async (memberUid: string) => {
    if (!onBulkMarkDuesPaid) return;
    setBulkMarkingUid(memberUid);
    try {
      await onBulkMarkDuesPaid(memberUid, duesYear);
    } finally {
      setBulkMarkingUid(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3">
        <div className="min-w-0">
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white leading-tight">
            Dasbor Monitoring Penelitian &amp; Pengurus Koperasi
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Persetujuan anggota · Matriks iuran kas multi-tahun · Benchmark lintas petani &amp; perlakuan riset
          </p>
        </div>
        <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-2 w-full no-print">
          {onRefreshResearchData && (
            <button
              type="button"
              onClick={onRefreshResearchData}
              disabled={researchDataLoading}
              aria-label="Muat Ulang Data Riset"
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${researchDataLoading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>
                {researchDataLoading ? 'Memuat...' : (
                  <>
                    Muat Ulang<span className="hidden md:inline"> Data Riset</span>
                  </>
                )}
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowPdfApproval(true)}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[#1B4332]/40 dark:border-emerald-700 text-[#1B4332] dark:text-emerald-300 text-xs font-bold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <FileDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Unduh PDF Riset
          </button>
          <button
            type="button"
            onClick={() => {
              const sheet = buildDuesXlsxSheet(
                members,
                dues,
                duesYear,
                coopSettings.defaultMonthlyAmountIdr,
                currentYear,
                currentMonth
              );
              downloadXlsxWorkbook(`buku_iuran_${duesYear}.xlsx`, [sheet]);
            }}
            aria-label={`Excel Iuran ${duesYear} (.xlsx)`}
            className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              <span className="hidden sm:inline">Excel </span>Iuran {duesYear} (.xlsx)
            </span>
          </button>
          {onSaveCoopSettings && (
            <button
              type="button"
              onClick={openCoopSettingsModal}
              aria-label="Pengaturan Koperasi"
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center justify-center gap-1.5 whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>
                Pengaturan<span className="hidden md:inline"> Koperasi</span>
              </span>
            </button>
          )}
          <button
            type="button"
            onClick={openNewAnnModal}
            className="col-span-2 sm:col-auto sm:ml-auto min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] flex items-center justify-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            Buat Pengumuman Baru
          </button>
        </div>
      </div>

      {/* Verifikasi & Status Keanggotaan Petani (Searchable & Bounded) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Verifikasi &amp; Status Keanggotaan Petani ({filteredMembers.length} / {members.length})
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Untuk membuka Mode Peneliti bagi rekan pengurus/peneliti, minta mereka masuk Google sekali lalu klik Jadikan Peneliti.
            </p>
          </div>
          <div className="inline-flex flex-wrap gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs">
            {(
              [
                { id: 'all', label: `Semua (${members.length})` },
                { id: 'pending', label: `Menunggu (${members.filter((m) => m.approvalStatus === 'pending').length})` },
                { id: 'approved', label: `Aktif (${members.filter((m) => m.approvalStatus === 'approved').length})` },
                { id: 'suspended', label: `Dibekukan (${members.filter((m) => m.approvalStatus === 'suspended').length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMemberStatusFilter(tab.id);
                  setShowAllMembers(false);
                }}
                className={`px-2.5 py-1 rounded-md font-semibold ${
                  memberStatusFilter === tab.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="relative no-print">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            aria-label="Cari nama petani, email, desa, atau poktan"
            value={memberSearch}
            onChange={(e) => {
              setMemberSearch(e.target.value);
              setShowAllMembers(false);
            }}
            placeholder="Cari nama petani, email, desa, atau kelompok tani..."
            className="w-full sm:max-w-sm min-h-[36px] pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
        </div>

        <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-[290px] overflow-y-auto pr-1">
          {filteredMembers.length === 0 ? (
            <p className="py-4 text-xs text-slate-500 dark:text-slate-400">
              Tidak ada anggota koperasi pada filter status/pencarian ini.
            </p>
          ) : (
            displayedMembers.map((m) => (
              <div key={m.uid} className="py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <p className="font-bold text-slate-900 dark:text-white">
                    {m.fullName || m.displayName}{' '}
                    <span className="font-normal text-slate-500 dark:text-slate-400">
                      · {m.email} · {m.villageName || 'Desa belum diisi'} · {m.farmerGroup || 'Poktan'}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Status:{' '}
                    <strong>
                      {m.approvalStatus === 'approved'
                        ? 'Aktif'
                        : m.approvalStatus === 'pending'
                          ? 'Menunggu Persetujuan'
                          : m.approvalStatus === 'suspended'
                            ? 'Dibekukan'
                            : 'Ditolak'}
                    </strong>{' '}
                    · Peran: {m.role === 'researcher_admin' ? 'Peneliti / Pengurus' : 'Petani Binaan'}
                    {m.role !== 'researcher_admin' && (memberArrearsMap.get(m.uid) || 0) > 0 && (
                      <span className="ml-1.5 font-semibold text-amber-700 dark:text-amber-300">
                        · Nunggak {memberArrearsMap.get(m.uid)} bln iuran
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5 no-print shrink-0">
                  {m.approvalStatus !== 'approved' && (
                    <button
                      type="button"
                      onClick={() => void onApproveMember(m.uid, 'approved', '')}
                      className="min-h-[34px] px-3 py-1 rounded-lg bg-[#1B4332] text-white font-semibold flex items-center gap-1"
                    >
                      <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      {m.approvalStatus === 'suspended' ? 'Aktifkan' : 'Setujui'}
                    </button>
                  )}
                  {m.approvalStatus === 'pending' && m.role !== 'researcher_admin' && (
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAction({
                          kind: 'memberStatus',
                          uid: m.uid,
                          status: 'rejected',
                          reason: 'Pendaftaran ditolak pengurus.',
                          title: 'Tolak Pendaftaran Anggota?',
                          description: `Pendaftaran atas nama ${m.fullName || m.displayName || m.email} akan ditolak dan akses sinkronisasi kebunnya dinonaktifkan.`,
                          confirmLabel: 'Ya, Tolak',
                          tone: 'danger',
                        })
                      }
                      className="min-h-[34px] px-3 py-1 rounded-lg border border-red-200 text-red-600 font-semibold flex items-center gap-1"
                    >
                      <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                      Tolak
                    </button>
                  )}
                  {m.approvalStatus === 'approved' && m.role !== 'researcher_admin' && (
                    <button
                      type="button"
                      onClick={() => {
                        const arrears = memberArrearsMap.get(m.uid) || 0;
                        const reason =
                          arrears > 0
                            ? `Tunggakan iuran kas bulanan (${arrears} bulan). Silakan lunasi iuran untuk mengaktifkan kembali akses & sinkronisasi.`
                            : 'Akses dibekukan sementara oleh pengurus koperasi.';
                        setPendingAction({
                          kind: 'memberStatus',
                          uid: m.uid,
                          status: 'suspended',
                          reason,
                          title: 'Bekukan Akses Anggota?',
                          description: `Akun ${m.fullName || m.displayName || m.email} akan dibekukan sementara. Sesuaikan alasan yang akan ditampilkan kepada anggota di bawah ini.`,
                          confirmLabel: 'Ya, Bekukan',
                          tone: 'warning',
                        });
                      }}
                      className="min-h-[34px] px-3 py-1 rounded-lg border border-amber-300 text-amber-800 dark:text-amber-300 font-semibold flex items-center gap-1"
                    >
                      <UserX className="w-3.5 h-3.5" aria-hidden="true" />
                      Bekukan
                    </button>
                  )}
                  {onChangeMemberRole &&
                    canManageMemberRole({
                      targetEmail: m.email,
                      targetUid: m.uid,
                      actorUid: currentUserUid,
                    }) && (
                      <button
                        type="button"
                        disabled={updatingRoleUid === m.uid}
                        onClick={() => {
                          const nextRole: UserRole =
                            m.role === 'researcher_admin' ? 'farmer_binaan' : 'researcher_admin';
                          setUpdatingRoleUid(m.uid);
                          void onChangeMemberRole(m, nextRole).finally(() => setUpdatingRoleUid(null));
                        }}
                        className={`min-h-[34px] px-3 py-1 rounded-lg font-semibold flex items-center gap-1 disabled:opacity-60 ${
                          m.role === 'researcher_admin'
                            ? 'border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                            : 'border border-[#1B4332]/30 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 text-[#1B4332] dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/50'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        {updatingRoleUid === m.uid
                          ? 'Menyimpan...'
                          : m.role === 'researcher_admin'
                            ? 'Turunkan ke Petani'
                            : 'Jadikan Peneliti'}
                      </button>
                    )}
                </div>
              </div>
            ))
          )}
        </div>

        {filteredMembers.length > 8 && (
          <button
            type="button"
            onClick={() => setShowAllMembers((v) => !v)}
            className="w-full min-h-[34px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 no-print"
          >
            {showAllMembers ? 'Ringkas (8 Anggota)' : `Tampilkan Semua (${filteredMembers.length} Anggota)`}
          </button>
        )}
      </section>

      {/* Matriks Iuran Kas Bulanan (Multi-Year, Searchable, Sticky Columns) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-white">
              Matriks Iuran Kas Bulanan (Jan–Des {duesYear})
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ketuk sel bulan untuk ubah status (<strong>✓ Lunas</strong> / <strong>B Dibebaskan</strong> / <strong>! Belum</strong>) &amp; catatan ({farmerDuesRows.length} anggota ditampilkan).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 no-print">
            <select
              aria-label="Pilih tahun matriks iuran"
              value={duesYear}
              onChange={(e) => setDuesYear(Number(e.target.value))}
              className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs font-mono font-bold"
            >
              {availableDuesYears.map((y) => (
                <option key={y} value={y}>Tahun {y}</option>
              ))}
            </select>
            <select
              aria-label="Filter status iuran anggota"
              value={duesStatusFilter}
              onChange={(e) => {
                setDuesStatusFilter(e.target.value as 'all' | 'arrears' | 'paid_full');
                setShowAllDuesRows(false);
              }}
              className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            >
              <option value="all">Semua Status</option>
              <option value="arrears">Ada Tunggakan</option>
              <option value="paid_full">Lunas s/d Bulan Ini</option>
            </select>
          </div>
        </div>

        <div className="relative no-print">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            aria-label="Cari anggota pada matriks iuran"
            value={duesSearch}
            onChange={(e) => {
              setDuesSearch(e.target.value);
              setShowAllDuesRows(false);
            }}
            placeholder="Cari nama petani, desa, atau poktan..."
            className="w-full sm:max-w-sm min-h-[34px] pl-8 pr-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
        </div>

        <div className="overflow-auto max-h-[290px] border border-slate-200 dark:border-slate-800 rounded-xl">
          <table className="w-full text-[11px] text-left border-collapse">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-950">
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pl-3 pr-3 font-semibold sticky left-0 bg-slate-50 dark:bg-slate-950 z-20">Anggota</th>
                {MONTH_FULL_ID.map((m) => (
                  <th key={m} className="py-2 px-1 text-center font-semibold">
                    {m.slice(0, 3)}
                  </th>
                ))}
                <th className="py-2 pl-2 pr-3 text-right font-semibold sticky right-0 bg-slate-50 dark:bg-slate-950 z-20">Total &amp; Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {farmerDuesRows.length === 0 ? (
                <tr>
                  <td colSpan={14} className="py-4 text-center text-slate-500 dark:text-slate-400">
                    Tidak ada anggota petani binaan pada filter ini.
                  </td>
                </tr>
              ) : (
                displayedDuesRows.map(({ member: m, evalRes }) => (
                  <tr key={m.uid}>
                    <td className="py-2 pl-3 pr-3 font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap sticky left-0 bg-white dark:bg-slate-900 z-10">
                      <span>{m.fullName || m.displayName}</span>
                      {m.approvalStatus === 'suspended' && (
                        <span className="ml-1.5 text-[10px] font-bold text-red-600 dark:text-red-400">(Dibekukan)</span>
                      )}
                    </td>
                    {evalRes.cells.map((cell) => {
                      const hasNote = Boolean(cell.note && cell.note.trim().length > 0);
                      return (
                        <td key={cell.month} className="py-1.5 px-0.5 text-center">
                          <button
                            type="button"
                            title={
                              hasNote
                                ? `${cell.monthFullLabel} ${duesYear}: ${cell.note}`
                                : `${cell.monthFullLabel} ${duesYear}: ${
                                    cell.state === 'paid'
                                      ? 'Lunas'
                                      : cell.state === 'waived'
                                        ? 'Dibebaskan'
                                        : cell.state === 'overdue'
                                          ? 'Nunggak / Belum Lunas'
                                          : 'Belum Jatuh Tempo'
                                  }`
                            }
                            onClick={() => {
                              setDueEditError(null);
                              setEditingDue({
                                memberUid: m.uid,
                                memberName: m.fullName || m.displayName || m.email,
                                year: duesYear,
                                month: cell.month,
                                monthLabel: cell.monthFullLabel,
                                status: cell.status,
                                note: cell.note || '',
                              });
                            }}
                            aria-label={`${m.fullName || m.displayName} ${cell.monthFullLabel} ${duesYear}: ${cell.state}${hasNote ? ' (bercatatan)' : ''}`}
                            className={`relative w-8 h-7 rounded font-mono font-bold transition-colors ${
                              cell.state === 'paid'
                                ? 'bg-emerald-600 text-white'
                                : cell.state === 'waived'
                                  ? 'bg-sky-600 text-white'
                                  : cell.state === 'overdue'
                                    ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                    : 'bg-slate-100 text-slate-400 dark:bg-slate-800'
                            }`}
                          >
                            {cell.state === 'paid'
                              ? '✓'
                              : cell.state === 'waived'
                                ? 'B'
                                : cell.state === 'overdue'
                                  ? '!'
                                  : '·'}
                            {hasNote && (
                              <span
                                aria-hidden="true"
                                className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-indigo-500 ring-1 ring-white dark:ring-slate-900"
                              />
                            )}
                          </button>
                        </td>
                      );
                    })}
                    <td className="py-2 pl-2 pr-3 text-right font-mono tabular-nums font-bold whitespace-nowrap sticky right-0 bg-white dark:bg-slate-900 z-10">
                      <div className="flex items-center justify-end gap-1.5">
                        <span>{formatIdr(evalRes.totalPaidYearIdr)}</span>
                        {onBulkMarkDuesPaid && evalRes.settledMonthsCount < 12 && (
                          <button
                            type="button"
                            disabled={bulkMarkingUid === m.uid}
                            onClick={() => void handleBulkMarkPaid(m.uid)}
                            title={`Tandai seluruh bulan ${duesYear} menjadi Lunas`}
                            className="px-2 py-0.5 rounded border border-emerald-300 dark:border-emerald-700 text-emerald-800 dark:text-emerald-300 font-sans text-[10px] font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-50 inline-flex items-center gap-0.5"
                          >
                            <CheckCheck className="w-3 h-3" aria-hidden="true" />
                            {bulkMarkingUid === m.uid ? '...' : 'Lunas 1 Thn'}
                          </button>
                        )}
                        {m.approvalStatus === 'suspended' ? (
                          <button
                            type="button"
                            onClick={() => void onApproveMember(m.uid, 'approved', '')}
                            className="px-2 py-0.5 rounded bg-[#1B4332] text-white font-sans text-[10px] font-semibold"
                          >
                            Aktifkan
                          </button>
                        ) : evalRes.isArrears ? (
                          <button
                            type="button"
                            onClick={() => {
                              const reason = `Tunggakan iuran kas bulanan (${evalRes.overdueMonths.length} bulan pada ${duesYear}). Lunasi iuran ke pengurus untuk mengaktifkan sinkronisasi kembali.`;
                              setPendingAction({
                                kind: 'memberStatus',
                                uid: m.uid,
                                status: 'suspended',
                                reason,
                                title: 'Bekukan Akses Anggota?',
                                description: `Akun ${m.fullName || m.displayName || m.email} akan dibekukan sementara. Sesuaikan alasan yang akan ditampilkan kepada anggota di bawah ini.`,
                                confirmLabel: 'Ya, Bekukan',
                                tone: 'warning',
                              });
                            }}
                            className="px-2 py-0.5 rounded border border-amber-300 text-amber-800 dark:text-amber-300 font-sans text-[10px] font-semibold hover:bg-amber-50 dark:hover:bg-amber-950/30"
                          >
                            Bekukan
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {farmerDuesRows.length > 10 && (
          <button
            type="button"
            onClick={() => setShowAllDuesRows((v) => !v)}
            className="w-full min-h-[34px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 no-print"
          >
            {showAllDuesRows ? 'Ringkas (10 Anggota)' : `Tampilkan Semua (${farmerDuesRows.length} Anggota)`}
          </button>
        )}
      </section>

      {/* Perbandingan Kelompok Perlakuan Riset & Benchmark Antar-Petani (Year + Search + Bounded Table) */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-3">
        <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Perbandingan Kinerja per Kelompok Perlakuan Riset &amp; Blok ({searchedBenchmarkRows.length})
          </h2>
          <div className="w-full lg:w-auto flex flex-col gap-1.5 lg:flex-row lg:flex-wrap lg:items-center lg:gap-2 no-print">
            {/* Row 1 on mobile: 2-column balanced filter selects */}
            <div className="grid grid-cols-2 gap-1.5 lg:flex lg:items-center lg:gap-2">
              <select
                aria-label="Filter tahun data kinerja riset"
                value={String(benchmarkYear)}
                onChange={(e) => setBenchmarkYear(e.target.value === 'all' ? 'all' : Number(e.target.value))}
                className="w-full lg:w-auto min-w-0 min-h-[36px] px-2 lg:px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] sm:text-xs font-mono truncate"
              >
                <option value="all">Semua Tahun</option>
                {availableDataYears.map((y) => (
                  <option key={y} value={String(y)}>Tahun {y}</option>
                ))}
              </select>
              <select
                aria-label="Filter spesies kopi"
                value={speciesFilter}
                onChange={(e) => setSpeciesFilter(e.target.value as typeof speciesFilter)}
                className="w-full lg:w-auto min-w-0 min-h-[36px] px-2 lg:px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-[11px] sm:text-xs truncate"
              >
                <option value="all">Semua Spesies</option>
                <option value="arabika">Arabika</option>
                <option value="robusta">Robusta</option>
                <option value="liberika">Liberika</option>
                <option value="tidak_diketahui">Campur / Lainnya</option>
              </select>
            </div>

            {/* Row 2 on mobile: 3-column compact export action tiles */}
            <div className="grid grid-cols-3 gap-1.5 lg:flex lg:items-center lg:gap-2">
              <button
                type="button"
                aria-label="Unduh Excel Benchmark (.xlsx)"
                onClick={handleExportBenchmarkXlsx}
                disabled={searchedBenchmarkRows.length === 0}
                className="w-full lg:w-auto min-h-[42px] lg:min-h-[36px] px-1.5 lg:px-3 py-1.5 lg:py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] lg:text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex flex-col lg:flex-row items-center justify-center gap-0.5 lg:gap-1.5 text-center leading-tight disabled:opacity-50"
              >
                <span className="inline-flex items-center gap-1 lg:gap-1.5">
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="lg:hidden">Benchmark</span>
                  <span className="hidden lg:inline">Excel Benchmark (.xlsx)</span>
                </span>
                <span className="lg:hidden text-[10px] font-mono text-slate-500 dark:text-slate-400">.xlsx</span>
              </button>
              <button
                type="button"
                aria-label="Unduh Dataset Riset (.xlsx)"
                onClick={() => void handleExportResearchDataset('xlsx')}
                disabled={exportingDataset || filteredBlocks.length === 0}
                className="w-full lg:w-auto min-h-[42px] lg:min-h-[36px] px-1.5 lg:px-3 py-1.5 lg:py-1 rounded-lg border border-emerald-300 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 text-[11px] lg:text-xs font-bold hover:bg-emerald-100 dark:hover:bg-emerald-950/50 flex flex-col lg:flex-row items-center justify-center gap-0.5 lg:gap-1.5 text-center leading-tight disabled:opacity-50"
              >
                <span className="inline-flex items-center gap-1 lg:gap-1.5">
                  <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="lg:hidden">{exportingDataset ? 'Proses...' : 'Dataset'}</span>
                  <span className="hidden lg:inline">{exportingDataset ? 'Menyiapkan...' : 'Dataset Riset (.xlsx)'}</span>
                </span>
                <span className="lg:hidden text-[10px] font-mono text-emerald-700/80 dark:text-emerald-300/80">.xlsx</span>
              </button>
              <button
                type="button"
                aria-label="Unduh Dataset SPSS / R (.csv)"
                onClick={() => void handleExportResearchDataset('csv')}
                disabled={exportingDataset || filteredBlocks.length === 0}
                className="w-full lg:w-auto min-h-[42px] lg:min-h-[36px] px-1.5 lg:px-3 py-1.5 lg:py-1 rounded-lg border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/30 text-indigo-800 dark:text-indigo-300 text-[11px] lg:text-xs font-bold hover:bg-indigo-100 dark:hover:bg-indigo-950/50 flex flex-col lg:flex-row items-center justify-center gap-0.5 lg:gap-1.5 text-center leading-tight disabled:opacity-50"
              >
                <span className="inline-flex items-center gap-1 lg:gap-1.5">
                  <FileDown className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="lg:hidden">SPSS / R</span>
                  <span className="hidden lg:inline">SPSS / R (.csv)</span>
                </span>
                <span className="lg:hidden text-[10px] font-mono text-indigo-700/80 dark:text-indigo-300/80">.csv</span>
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
          {benchmark.treatmentSummary.map((tr) => (
            <div key={tr.program} className="p-2.5 sm:p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs space-y-0.5">
              <p className="font-bold text-slate-900 dark:text-white">{tr.label}</p>
              <p className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                {tr.blockCount} blok ({tr.totalAreaHa} ha)
              </p>
              <p className="font-mono tabular-nums font-bold text-[#1B4332] dark:text-emerald-300">
                Rata-rata Hasil: {formatNumber(tr.avgYieldGreenBeanKgPerHa, 0)} kg GB/ha · Petik Merah {tr.avgRedCherryPercent}%
              </p>
            </div>
          ))}
        </div>

        <div className="relative no-print">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            aria-label="Cari blok, petani, atau desa pada benchmark"
            value={benchmarkSearch}
            onChange={(e) => {
              setBenchmarkSearch(e.target.value);
              setShowAllBenchmark(false);
            }}
            placeholder="Cari nama blok, petani, desa, atau kelompok tani..."
            className="w-full sm:max-w-sm min-h-[34px] pl-8 pr-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
          />
        </div>

        <div className="overflow-auto max-h-[290px]">
          <table className="w-full text-xs text-left border-collapse">
            <thead className="sticky top-0 bg-white dark:bg-slate-900 z-10">
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <th className="py-2 pr-3 font-semibold">Petani &amp; Blok</th>
                <th className="py-2 px-2 font-semibold">Kultivar / Mdpl</th>
                <th className="py-2 px-2 text-right font-semibold">Green Bean/ha</th>
                <th className="py-2 px-2 text-right font-semibold">Petik Merah</th>
                <th className="py-2 px-2 text-right font-semibold">Laba Bersih</th>
                <th className="py-2 px-2 text-right font-semibold">OPT Aktif</th>
                <th className="py-2 pl-2 text-right font-semibold no-print">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {searchedBenchmarkRows.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-4 text-center text-slate-500 dark:text-slate-400">
                    Belum ada blok kebun terdaftar pada filter ini.
                  </td>
                </tr>
              ) : (
                displayedBenchmarkRows.map((row) => {
                  const cult = getCultivarById(row.block.cultivarId);
                  return (
                    <tr key={row.block.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                      <td className="py-2.5 pr-3">
                        <p className="font-bold text-slate-900 dark:text-white">
                          {row.block.blockName}
                          {row.block.isArchived && (
                            <span className="ml-1.5 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                              (Arsip)
                            </span>
                          )}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {row.block.farmerName} · {row.block.villageName}
                        </p>
                      </td>
                      <td className="py-2.5 px-2 text-slate-600 dark:text-slate-300">
                        {cult.name.split('(')[0].trim()} · {row.block.elevationMdpl} mdpl
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold whitespace-nowrap">
                        {formatNumber(row.yieldGreenBeanKgPerHa, 0)} kg
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {row.avgRedCherryPercent}%
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-[#1B4332] dark:text-emerald-300 whitespace-nowrap">
                        {formatIdr(row.netProfitIdr)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                        {row.activeOptCount}
                      </td>
                      <td className="py-2.5 pl-2 text-right no-print whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenBlock(row.block.id)}
                          className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Buka Blok
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {searchedBenchmarkRows.length > 8 && (
          <button
            type="button"
            onClick={() => setShowAllBenchmark((v) => !v)}
            className="w-full min-h-[34px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 no-print"
          >
            {showAllBenchmark ? 'Ringkas (8 Blok)' : `Tampilkan Semua (${searchedBenchmarkRows.length} Blok)`}
          </button>
        )}
      </section>

      {/* Pengumuman & Kasus OPT Kritis Lintas Desa */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-[#9B2226] dark:text-rose-400" aria-hidden="true" />
              Daftar Kasus OPT Terpantau Lintas Desa ({criticalOptLogs.length})
            </h2>
            <select
              aria-label="Filter prioritas kasus OPT"
              value={optSeverityFilter}
              onChange={(e) => {
                setOptSeverityFilter(e.target.value as 'all' | 'high' | 'other');
                setShowAllOptCases(false);
              }}
              className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs no-print"
            >
              <option value="all">Semua Keparahan</option>
              <option value="high">Prioritas Tinggi (≥75%)</option>
              <option value="other">Pemantauan Awal</option>
            </select>
          </div>

          <div className="relative no-print">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              aria-label="Cari kasus OPT, blok, atau desa"
              value={optSearch}
              onChange={(e) => {
                setOptSearch(e.target.value);
                setShowAllOptCases(false);
              }}
              placeholder="Cari jenis OPT, blok, atau nama desa..."
              className="w-full min-h-[34px] pl-8 pr-3 py-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-xs"
            />
          </div>

          {criticalOptLogs.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 py-2">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" aria-hidden="true" />
              Tidak ada kasus OPT aktif pada filter ini.
            </p>
          ) : (
            <>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-[280px] overflow-y-auto pr-1">
                {displayedOptLogs.map((c) => (
                  <div key={c.id} className="py-2 flex items-start justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <p className="font-bold text-slate-900 dark:text-white">
                        {c.targetName} — {c.blockName} ({c.villageName})
                      </p>
                      <p className="text-slate-600 dark:text-slate-300">
                        {c.date} · Skor Bukti {c.evidenceScore}% · {c.affectedTreesCount ?? 0} pohon · {c.actionTaken}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenBlock(c.blockId)}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 dark:border-slate-700 text-[11px] font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0 no-print"
                    >
                      Buka
                    </button>
                  </div>
                ))}
              </div>
              {criticalOptLogs.length > 6 && (
                <button
                  type="button"
                  onClick={() => setShowAllOptCases((v) => !v)}
                  className="w-full min-h-[34px] px-3 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 no-print"
                >
                  {showAllOptCases ? 'Ringkas (6 Kasus)' : `Tampilkan Semua (${criticalOptLogs.length} Kasus)`}
                </button>
              )}
            </>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 sm:p-4 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
              Kelola Pengumuman Koperasi ({announcements.length})
            </h2>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs max-h-[290px] overflow-y-auto pr-1">
            {announcements.length === 0 ? (
              <p className="py-3 text-slate-500 dark:text-slate-400">Belum ada pengumuman koperasi diterbitkan.</p>
            ) : (
              announcements.map((a) => (
                <div key={a.id} className="py-2.5 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 dark:text-white">{a.title}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {a.category}
                      {a.targetGroup ? ` · ${a.targetGroup}` : ''}
                      {a.eventDate ? ` · ${a.eventDate}` : ''}
                    </p>
                    <p className="text-slate-600 dark:text-slate-300 mt-0.5">{a.body}</p>
                  </div>
                  <div className="flex items-center gap-1 no-print shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditAnnModal(a)}
                      aria-label={`Edit pengumuman ${a.title}`}
                      className="p-1.5 rounded hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingAction({
                          kind: 'deleteAnnouncement',
                          id: a.id,
                          title: 'Hapus Pengumuman Koperasi?',
                          description: `Pengumuman "${a.title}" akan dihapus permanen dari dashboard seluruh anggota.`,
                          confirmLabel: 'Ya, Hapus',
                          tone: 'danger',
                        })
                      }
                      aria-label={`Hapus pengumuman ${a.title}`}
                      className="p-1.5 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      {showAnnModal && (
        <div role="dialog" aria-modal="true" aria-labelledby="ann-modal-title" className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/55 p-2.5 sm:p-4 overflow-y-auto">
          <form onSubmit={handlePublishAnnouncement} className="w-full max-w-md my-auto max-h-[92dvh] flex flex-col rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden shadow-xl">
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 shrink-0">
              <h3 id="ann-modal-title" className="text-base font-bold text-slate-900 dark:text-white">
                {editingAnn ? 'Edit Pengumuman Koperasi' : 'Buat Pengumuman Kelompok Tani'}
              </h3>
              <button
                type="button"
                disabled={savingAnn}
                onClick={() => setShowAnnModal(false)}
                aria-label="Tutup form pengumuman"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-3">
              {annError && (
                <div role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                  {annError}
                </div>
              )}
              <div>
                <label htmlFor="ann-title" className="block text-xs font-semibold mb-1">Judul Pengumuman</label>
                <input id="ann-title" type="text" required minLength={3} maxLength={150} value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="ann-cat" className="block text-xs font-semibold mb-1">Kategori</label>
                  <SelectWithManual
                    id="ann-cat"
                    value={annCat}
                    onChange={(v) => setAnnCat(v as CoopAnnouncement['category'])}
                    options={[
                      { value: 'jadwal', label: 'Jadwal' },
                      { value: 'penting', label: 'Penting' },
                      { value: 'info', label: 'Info' },
                    ]}
                    manualPlaceholder="Contoh: Peringatan Cuaca / Rapat"
                    maxLength={40}
                    required
                  />
                </div>
                <div>
                  <label htmlFor="ann-date" className="block text-xs font-semibold mb-1">Tanggal Kegiatan</label>
                  <input id="ann-date" type="date" value={annDate} onChange={(e) => setAnnDate(e.target.value)} className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
                </div>
              </div>
              <div>
                <label htmlFor="ann-target" className="block text-xs font-semibold mb-1">Sasaran Kelompok Tani</label>
                <SelectWithManual
                  id="ann-target"
                  value={annTargetGroup}
                  onChange={(v) => setAnnTargetGroup(v)}
                  options={targetGroupOptions}
                  manualPlaceholder="Contoh: Poktan Lereng Selatan / Desa Pegasing"
                  maxLength={120}
                />
              </div>
              <div>
                <label htmlFor="ann-loc" className="block text-xs font-semibold mb-1">Lokasi (Opsional)</label>
                <input id="ann-loc" type="text" maxLength={150} value={annLocation} onChange={(e) => setAnnLocation(e.target.value)} className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </div>
              <div>
                <label htmlFor="ann-body" className="block text-xs font-semibold mb-1">Isi Pengumuman</label>
                <textarea id="ann-body" rows={3} required minLength={3} maxLength={2000} value={annBody} onChange={(e) => setAnnBody(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm" />
              </div>
            </div>
            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 shrink-0 bg-white dark:bg-slate-900">
              <button type="button" disabled={savingAnn} onClick={() => setShowAnnModal(false)} className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold">
                Batal
              </button>
              <button type="submit" disabled={savingAnn} className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] disabled:opacity-60">
                {savingAnn
                  ? 'Menyimpan...'
                  : editingAnn
                    ? 'Simpan Perubahan'
                    : 'Terbitkan Pengumuman'}
              </button>
            </div>
          </form>
        </div>
      )}

      {showSettingsModal && onSaveCoopSettings && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="coop-settings-modal-title"
          className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/55 p-3 sm:p-4 overflow-y-auto"
          onClick={() => {
            if (!savingSettings) setShowSettingsModal(false);
          }}
        >
          <form
            onSubmit={handleSaveSettingsSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md my-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <h3 id="coop-settings-modal-title" className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <Settings className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
                Pengaturan Koperasi
              </h3>
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => setShowSettingsModal(false)}
                aria-label="Tutup pengaturan koperasi"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-3">
              {settingsError && (
                <div role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30 text-xs text-red-700 dark:text-red-300">
                  {settingsError}
                </div>
              )}
              <div>
                <label htmlFor="coop-name-input" className="block text-xs font-semibold mb-1">
                  Nama Koperasi / Kelompok Utama
                </label>
                <input
                  id="coop-name-input"
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  value={settingsName}
                  onChange={(e) => setSettingsName(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="coop-amount-input" className="block text-xs font-semibold mb-1">
                    Iuran Bulanan Standar (Rp)
                  </label>
                  <input
                    id="coop-amount-input"
                    type="text"
                    inputMode="decimal"
                    required
                    value={settingsAmount}
                    onChange={(e) => setSettingsAmount(sanitizeDecimalDraft(e.target.value))}
                    placeholder="Contoh: 50000"
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="coop-dueday-input" className="block text-xs font-semibold mb-1">
                    Jatuh Tempo (Tgl 1–28)
                  </label>
                  <input
                    id="coop-dueday-input"
                    type="number"
                    required
                    min={1}
                    max={28}
                    step={1}
                    value={settingsDueDay}
                    onChange={(e) => setSettingsDueDay(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm font-mono tabular-nums"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Perubahan berlaku sebagai acuan iuran dan nama koperasi pada dasbor anggota serta ekspor Excel (.xlsx) iuran.
              </p>
            </div>

            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50/70 dark:bg-slate-950/40">
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => setShowSettingsModal(false)}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingSettings}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] disabled:opacity-60 flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={pendingAction !== null}
        title={pendingAction?.title || ''}
        description={pendingAction?.description || ''}
        confirmLabel={pendingAction?.confirmLabel || 'Konfirmasi'}
        tone={pendingAction?.tone || 'danger'}
        busy={executingAction}
        reasonLabel={
          pendingAction?.kind === 'memberStatus'
            ? pendingAction.status === 'rejected'
              ? 'Alasan Penolakan (ditampilkan ke pendaftar)'
              : 'Alasan Pembekuan (ditampilkan ke anggota)'
            : undefined
        }
        reasonValue={pendingAction?.kind === 'memberStatus' ? pendingAction.reason : ''}
        reasonMaxLength={300}
        onReasonChange={
          pendingAction?.kind === 'memberStatus'
            ? (nextReason) =>
                setPendingAction((prev) =>
                  prev && prev.kind === 'memberStatus' ? { ...prev, reason: nextReason } : prev
                )
            : undefined
        }
        onCancel={() => {
          if (!executingAction) setPendingAction(null);
        }}
        onConfirm={() => void handleConfirmAdminAction()}
      />

      {editingDue && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="due-edit-title"
          className="fixed inset-0 z-50 flex items-start sm:items-center justify-center bg-black/55 p-3 sm:p-4 overflow-y-auto"
          onClick={() => {
            if (!savingDueEdit) setEditingDue(null);
          }}
        >
          <form
            onSubmit={handleSaveDueEditSubmit}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md my-auto rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl overflow-hidden"
          >
            <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <div>
                <h3 id="due-edit-title" className="text-base font-bold text-slate-900 dark:text-white">
                  Edit Status Iuran Kas
                </h3>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {editingDue.memberName} · {editingDue.monthLabel} {editingDue.year}
                </p>
              </div>
              <button
                type="button"
                disabled={savingDueEdit}
                onClick={() => setEditingDue(null)}
                aria-label="Tutup edit status iuran"
                className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-4 sm:p-5 space-y-3 text-xs">
              {dueEditError && (
                <div role="alert" className="p-3 rounded-xl border border-red-200 bg-red-50 dark:border-red-900 dark:bg-red-950/30 text-red-700 dark:text-red-300">
                  {dueEditError}
                </div>
              )}
              <div>
                <label htmlFor="due-status-select" className="block font-semibold mb-1">
                  Status Pembayaran
                </label>
                <select
                  id="due-status-select"
                  value={editingDue.status}
                  onChange={(e) =>
                    setEditingDue((prev) =>
                      prev ? { ...prev, status: e.target.value as CoopDueRecord['status'] } : prev
                    )
                  }
                  className="w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                >
                  <option value="paid">Lunas (Paid)</option>
                  <option value="unpaid">Belum Lunas (Unpaid)</option>
                  <option value="waived">Dibebaskan (Waived)</option>
                </select>
              </div>
              <div>
                <label htmlFor="due-note-input" className="block font-semibold mb-1">
                  Catatan (Opsional, maks 300 karakter)
                </label>
                <textarea
                  id="due-note-input"
                  rows={3}
                  maxLength={300}
                  value={editingDue.note}
                  onChange={(e) =>
                    setEditingDue((prev) => (prev ? { ...prev, note: e.target.value } : prev))
                  }
                  placeholder="Contoh: Dibebaskan karena gagal panen / bayar via transfer BRI"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm"
                />
                <p className="text-[11px] text-slate-400 text-right mt-0.5 font-mono">
                  {editingDue.note.length}/300
                </p>
              </div>
            </div>
            <div className="px-4 sm:px-5 py-3 border-t border-slate-200 dark:border-slate-800 flex justify-end gap-2 bg-slate-50/70 dark:bg-slate-950/40">
              <button
                type="button"
                disabled={savingDueEdit}
                onClick={() => setEditingDue(null)}
                className="min-h-[40px] px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-semibold"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingDueEdit}
                className="min-h-[40px] px-4 py-2 rounded-lg bg-[#1B4332] text-white text-xs font-bold hover:bg-[#143326] disabled:opacity-60"
              >
                {savingDueEdit ? 'Menyimpan...' : 'Simpan Status'}
              </button>
            </div>
          </form>
        </div>
      )}

      <PdfApprovalModal
        open={showPdfApproval}
        reportTitle="Laporan Monitoring Riset & Koperasi"
        reportSubtitle={`${coopSettings.coopName} · Iuran ${duesYear}`}
        busy={generatingPdf}
        busyLabel="Sinkronisasi & membuat PDF..."
        onCancel={() => {
          if (!generatingPdf) setShowPdfApproval(false);
        }}
        onDownload={(approval: ReportApprovalOptions) => void handleDownloadResearchPdf(approval)}
      />
    </div>
  );
};
