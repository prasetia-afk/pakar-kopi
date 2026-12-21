import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  CloudSun,
  Droplets,
  PackageCheck,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CoffeeBlock,
  DailyDryingReading,
  HarvestLog,
  PostHarvestLog,
  PostHarvestStatus,
  ProcessMethod,
  WeatherSummary,
} from '../types/coffee';
import {
  FERMENTATION_METHOD_LABELS,
  POST_HARVEST_STATUS_LABELS,
  SNI_TARGET_MOISTURE_PCT,
  analyzePostHarvestBatch,
  validatePostHarvestLogInput,
} from '../domain/postHarvestEngine';
import { makeSafeId } from '../lib/coffeeStore';
import { formatNumber, formatShortDate, todayIsoDate } from '../utils/formatters';

interface PostHarvestTrackerProps {
  block: CoffeeBlock;
  currentUserUid: string;
  logs: PostHarvestLog[];
  harvests: HarvestLog[];
  weather?: WeatherSummary | null;
  onSaveLog: (log: PostHarvestLog, isNew: boolean) => Promise<void>;
  onDeleteLog: (id: string) => Promise<void>;
  defaultOpen?: boolean;
}

const STATUS_BADGE: Record<PostHarvestStatus, string> = {
  fermenting: 'bg-sky-50 text-sky-800 border-sky-200',
  drying: 'bg-amber-50 text-amber-800 border-amber-200',
  stored: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  completed: 'bg-stone-100 text-stone-700 border-stone-200',
};

export const PostHarvestTracker: React.FC<PostHarvestTrackerProps> = ({
  block,
  currentUserUid,
  logs,
  harvests,
  weather,
  onSaveLog,
  onDeleteLog,
  defaultOpen = false,
}) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [readingTargetId, setReadingTargetId] = useState<string | null>(null);
  const [readingDate, setReadingDate] = useState(todayIsoDate());
  const [readingMoisture, setReadingMoisture] = useState('');
  const [readingNote, setReadingNote] = useState('');
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  // Batch form fields
  const [batchCode, setBatchCode] = useState('');
  const [linkedHarvestId, setLinkedHarvestId] = useState('');
  const [startDate, setStartDate] = useState(todayIsoDate());
  const [processMethod, setProcessMethod] = useState<ProcessMethod>('full_washed');
  const [fermentationMethod, setFermentationMethod] = useState('basah_18_24j');
  const [fermentationHours, setFermentationHours] = useState('24');
  const [initialWetKg, setInitialWetKg] = useState('');
  const [initialMoisturePercent, setInitialMoisturePercent] = useState('52');
  const [finalParchmentKg, setFinalParchmentKg] = useState('');
  const [storedGreenBeanKg, setStoredGreenBeanKg] = useState('');
  const [afterStorageGreenBeanKg, setAfterStorageGreenBeanKg] = useState('');
  const [storageDays, setStorageDays] = useState('');
  const [storageTempC, setStorageTempC] = useState('');
  const [storageHumidityPct, setStorageHumidityPct] = useState('');
  const [status, setStatus] = useState<PostHarvestStatus>('drying');
  const [notes, setNotes] = useState('');

  const sortedLogs = useMemo(
    () => [...logs].sort((a, b) => b.startDate.localeCompare(a.startDate)),
    [logs]
  );

  const weatherOverview = useMemo(() => {
    const sample: PostHarvestLog = {
      id: 'preview',
      ownerUid: currentUserUid,
      blockId: block.id,
      batchCode: 'PREVIEW',
      startDate: todayIsoDate(),
      processMethod: 'full_washed',
      fermentationMethod: 'basah_18_24j',
      initialWetKg: 100,
      initialMoisturePercent: 50,
      dailyDryingLogs: [],
      status: 'drying',
    };
    return analyzePostHarvestBatch(sample, weather);
  }, [block.id, currentUserUid, weather]);

  const openNewModal = () => {
    setEditingId(null);
    setBatchCode(`BP-${new Date().getFullYear()}-${String(logs.length + 1).padStart(2, '0')}`);
    setLinkedHarvestId('');
    setStartDate(todayIsoDate());
    setProcessMethod('full_washed');
    setFermentationMethod('basah_18_24j');
    setFermentationHours('24');
    setInitialWetKg('');
    setInitialMoisturePercent('52');
    setFinalParchmentKg('');
    setStoredGreenBeanKg('');
    setAfterStorageGreenBeanKg('');
    setStorageDays('');
    setStorageTempC('');
    setStorageHumidityPct('');
    setStatus('drying');
    setNotes('');
    setFormError('');
    setShowModal(true);
  };

  const openEditModal = (log: PostHarvestLog) => {
    setEditingId(log.id);
    setBatchCode(log.batchCode);
    setLinkedHarvestId(log.linkedHarvestId || '');
    setStartDate(log.startDate);
    setProcessMethod(log.processMethod);
    setFermentationMethod(log.fermentationMethod);
    setFermentationHours(log.fermentationHours !== undefined ? String(log.fermentationHours) : '');
    setInitialWetKg(String(log.initialWetKg));
    setInitialMoisturePercent(String(log.initialMoisturePercent));
    setFinalParchmentKg(log.finalParchmentKg !== undefined ? String(log.finalParchmentKg) : '');
    setStoredGreenBeanKg(log.storedGreenBeanKg !== undefined ? String(log.storedGreenBeanKg) : '');
    setAfterStorageGreenBeanKg(
      log.afterStorageGreenBeanKg !== undefined ? String(log.afterStorageGreenBeanKg) : ''
    );
    setStorageDays(log.storageDays !== undefined ? String(log.storageDays) : '');
    setStorageTempC(log.storageTempC !== undefined ? String(log.storageTempC) : '');
    setStorageHumidityPct(
      log.storageHumidityPct !== undefined ? String(log.storageHumidityPct) : ''
    );
    setStatus(log.status);
    setNotes(log.notes || '');
    setFormError('');
    setShowModal(true);
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    const existing = editingId ? logs.find((l) => l.id === editingId) : undefined;
    const wetKg = Number(initialWetKg);
    const initKa = Number(initialMoisturePercent);
    const fermHrs = fermentationHours.trim() ? Number(fermentationHours) : undefined;
    const finHs = finalParchmentKg.trim() ? Number(finalParchmentKg) : undefined;
    const storedGb = storedGreenBeanKg.trim() ? Number(storedGreenBeanKg) : undefined;
    const afterGb = afterStorageGreenBeanKg.trim() ? Number(afterStorageGreenBeanKg) : undefined;
    const sDays = storageDays.trim() ? Math.round(Number(storageDays)) : undefined;
    const sTemp = storageTempC.trim() ? Number(storageTempC) : undefined;
    const sRh = storageHumidityPct.trim() ? Number(storageHumidityPct) : undefined;

    const validation = validatePostHarvestLogInput({
      batchCode: batchCode.trim(),
      startDate,
      initialWetKg: wetKg,
      initialMoisturePercent: initKa,
      fermentationHours: fermHrs,
      dailyDryingLogs: existing?.dailyDryingLogs || [],
      storedGreenBeanKg: storedGb,
      afterStorageGreenBeanKg: afterGb,
      storageDays: sDays,
    });
    if (!validation.ok) {
      setFormError(validation.error);
      return;
    }

    const payload: PostHarvestLog = {
      id: existing ? existing.id : makeSafeId('ph'),
      ownerUid: existing ? existing.ownerUid : currentUserUid,
      blockId: block.id,
      batchCode: batchCode.trim(),
      ...(linkedHarvestId ? { linkedHarvestId } : {}),
      startDate,
      processMethod,
      fermentationMethod,
      ...(fermHrs !== undefined ? { fermentationHours: fermHrs } : {}),
      initialWetKg: wetKg,
      initialMoisturePercent: initKa,
      dailyDryingLogs: existing ? existing.dailyDryingLogs : [],
      ...(finHs !== undefined ? { finalParchmentKg: finHs } : {}),
      ...(storedGb !== undefined ? { storedGreenBeanKg: storedGb } : {}),
      ...(afterGb !== undefined ? { afterStorageGreenBeanKg: afterGb } : {}),
      ...(sDays !== undefined ? { storageDays: sDays } : {}),
      ...(sTemp !== undefined ? { storageTempC: sTemp } : {}),
      ...(sRh !== undefined ? { storageHumidityPct: sRh } : {}),
      status,
      ...(notes.trim() ? { notes: notes.trim() } : {}),
      ...(existing?.createdAt ? { createdAt: existing.createdAt } : {}),
      ...(existing?.updatedAt ? { updatedAt: existing.updatedAt } : {}),
    };

    setSaving(true);
    try {
      await onSaveLog(payload, !existing);
      setShowModal(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menyimpan batch pasca-panen.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddDailyReading = async (log: PostHarvestLog) => {
    const ka = Number(readingMoisture);
    if (!Number.isFinite(ka) || ka < 5 || ka > 90) {
      setFormError('Kadar air harian harus di antara 5% hingga 90%.');
      return;
    }
    const newEntry: DailyDryingReading = {
      date: readingDate,
      moisturePercent: Number(ka.toFixed(1)),
      ...(readingNote.trim() ? { note: readingNote.trim() } : {}),
    };
    const merged = [
      ...(log.dailyDryingLogs || []).filter((r) => r.date !== readingDate),
      newEntry,
    ]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-60);

    const nextStatus: PostHarvestStatus =
      ka <= SNI_TARGET_MOISTURE_PCT && log.status === 'drying' ? 'stored' : log.status;

    setSaving(true);
    setFormError('');
    try {
      await onSaveLog(
        {
          ...log,
          dailyDryingLogs: merged,
          status: nextStatus,
        },
        false
      );
      setReadingTargetId(null);
      setReadingMoisture('');
      setReadingNote('');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Gagal menambah pembacaan kadar air.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#e7dfcf] bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#faf7f2] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 border border-amber-200/70">
            <Droplets className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-[#2f2118]">Log Tahap Pasca-Panen</h3>
              <span className="rounded-md bg-[#f3ede2] px-1.5 py-0.5 text-[10px] font-bold text-[#5a4635]">
                {sortedLogs.length} Batch
              </span>
            </div>
            <p className="text-[11px] text-[#6d5948] truncate">
              Fermentasi, penjemuran harian (BMKG), estimasi 12,5% KA SNI & susut simpan gudang
            </p>
          </div>
        </div>
        {isOpen ? (
          <ChevronUp className="h-4 w-4 shrink-0 text-[#6d5948]" />
        ) : (
          <ChevronDown className="h-4 w-4 shrink-0 text-[#6d5948]" />
        )}
      </button>

      {isOpen && (
        <div className="border-t border-[#efe7d8] p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
            <div
              className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs ${
                weatherOverview.weatherRiskLevel === 'risiko_tinggi'
                  ? 'border-rose-200 bg-rose-50 text-rose-800'
                  : weatherOverview.weatherRiskLevel === 'waspada'
                    ? 'border-amber-200 bg-amber-50 text-amber-800'
                    : 'border-emerald-200 bg-emerald-50 text-emerald-800'
              }`}
            >
              <CloudSun className="mt-0.5 h-4 w-4 shrink-0" />
              <span>
                <strong>Saran Jemur Cuaca:</strong> {weatherOverview.weatherRiskNote}
              </span>
            </div>
            <button
              type="button"
              onClick={openNewModal}
              className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#4a3222] px-3.5 py-2 text-xs font-bold text-white hover:bg-[#3a2619] transition-colors cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Batch
            </button>
          </div>

          {sortedLogs.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#d9ceb8] bg-[#faf7f2] px-4 py-6 text-center text-xs text-[#6d5948]">
              Belum ada batch pasca-panen tercatat untuk blok ini. Catat batch fermentasi & penjemuran untuk memantau estimasi hari kering menuju standar 12,5% KA SNI.
            </div>
          ) : (
            <div className="space-y-3">
              {sortedLogs.map((log) => {
                const analysis = analyzePostHarvestBatch(log, weather);
                const isAddingReading = readingTargetId === log.id;
                return (
                  <div
                    key={log.id}
                    className="rounded-xl border border-[#e7dfcf] bg-[#fcfaf6] p-3.5 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-bold text-[#2f2118]">{log.batchCode}</span>
                          <span
                            className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${STATUS_BADGE[log.status]}`}
                          >
                            {POST_HARVEST_STATUS_LABELS[log.status]}
                          </span>
                          {analysis.sniMoistureOk && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-1.5 py-0.5 text-[10px] font-bold text-emerald-800">
                              <PackageCheck className="h-3 w-3" />
                              SNI ≤12,5%
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#6d5948]">
                          Mulai {formatShortDate(log.startDate)} ·{' '}
                          {FERMENTATION_METHOD_LABELS[log.fermentationMethod] ||
                            log.fermentationMethod}
                          {log.fermentationHours ? ` (${log.fermentationHours} jam)` : ''} · Awal{' '}
                          {formatNumber(log.initialWetKg, 1)} kg basah
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(log)}
                          className="rounded-lg border border-[#d9ceb8] bg-white px-2.5 py-1 text-[11px] font-semibold text-[#3f2f22] hover:bg-[#f3ede2] cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm(`Hapus batch ${log.batchCode}?`)) {
                              void onDeleteLog(log.id);
                            }
                          }}
                          aria-label={`Hapus batch ${log.batchCode}`}
                          className="rounded-lg border border-rose-200 bg-rose-50 p-1 text-rose-700 hover:bg-rose-100 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {/* Progress bar toward SNI 12.5% */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-semibold">
                        <span className="text-[#4d3c2e]">
                          KA terkini:{' '}
                          <strong className="text-[#2f2118]">
                            {formatNumber(analysis.latestMoisturePercent, 1)}%
                          </strong>{' '}
                          (awal {formatNumber(log.initialMoisturePercent, 1)}% → target 12,5%)
                        </span>
                        <span className={analysis.sniMoistureOk ? 'text-emerald-700' : 'text-amber-700'}>
                          {analysis.sniMoistureOk
                            ? 'Siap Simpan / SNI'
                            : `±${analysis.estimatedDaysToSni125} hari lagi`}
                        </span>
                      </div>
                      <div className="h-2 w-full rounded-full bg-[#e9e0d0] overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all ${
                            analysis.sniMoistureOk ? 'bg-emerald-600' : 'bg-amber-500'
                          }`}
                          style={{ width: `${analysis.progressToSniPct}%` }}
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                      <div className="rounded-lg bg-white border border-[#efe7d8] px-2.5 py-1.5">
                        <span className="text-[#6d5948] block">Laju Jemur</span>
                        <strong className="text-[#2f2118]">
                          {formatNumber(analysis.weatherAdjustedRatePerDayPct, 2)}%/hari
                        </strong>
                      </div>
                      <div className="rounded-lg bg-white border border-[#efe7d8] px-2.5 py-1.5">
                        <span className="text-[#6d5948] block">Estimasi Kering</span>
                        <strong className="text-[#2f2118]">
                          {analysis.estimatedFinishDateIso
                            ? formatShortDate(analysis.estimatedFinishDateIso)
                            : '-'}
                        </strong>
                      </div>
                      <div className="rounded-lg bg-white border border-[#efe7d8] px-2.5 py-1.5">
                        <span className="text-[#6d5948] block">Susut Kering (HS)</span>
                        <strong className="text-[#2f2118]">
                          {analysis.dryingShrinkPercent !== null
                            ? `${formatNumber(analysis.dryingShrinkPercent, 1)}%`
                            : '-'}
                        </strong>
                      </div>
                      <div className="rounded-lg bg-white border border-[#efe7d8] px-2.5 py-1.5">
                        <span className="text-[#6d5948] block">Susut Simpan</span>
                        <strong className="text-[#2f2118]">
                          {analysis.storageShrinkPercent !== null
                            ? `${formatNumber(analysis.storageShrinkPercent, 2)}%`
                            : '-'}
                        </strong>
                      </div>
                    </div>

                    {/* Recent readings */}
                    {log.dailyDryingLogs.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {log.dailyDryingLogs.slice(-6).map((r) => (
                          <span
                            key={r.date}
                            className="rounded-lg bg-white border border-[#e7dfcf] px-2 py-0.5 text-[10px] font-semibold text-[#4d3c2e]"
                          >
                            {r.date.slice(5)}: <strong>{formatNumber(r.moisturePercent, 1)}%</strong>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Inline quick moisture reading form */}
                    {isAddingReading ? (
                      <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-3 space-y-2">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <input
                            type="date"
                            value={readingDate}
                            onChange={(e) => setReadingDate(e.target.value)}
                            className="rounded-lg border border-[#d9ceb8] bg-white px-2.5 py-1.5 text-xs"
                          />
                          <input
                            type="number"
                            step="0.1"
                            min="5"
                            max="90"
                            placeholder="Kadar air (%) mis. 18.5"
                            value={readingMoisture}
                            onChange={(e) => setReadingMoisture(e.target.value)}
                            className="rounded-lg border border-[#d9ceb8] bg-white px-2.5 py-1.5 text-xs"
                          />
                          <input
                            type="text"
                            placeholder="Catatan cuaca/balik biji (opsional)"
                            value={readingNote}
                            onChange={(e) => setReadingNote(e.target.value)}
                            className="rounded-lg border border-[#d9ceb8] bg-white px-2.5 py-1.5 text-xs"
                          />
                        </div>
                        {formError && <p className="text-[11px] font-semibold text-rose-700">{formError}</p>}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={saving}
                            onClick={() => void handleAddDailyReading(log)}
                            className="rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
                          >
                            {saving ? 'Menyimpan...' : 'Simpan KA Harian'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setReadingTargetId(null);
                              setFormError('');
                            }}
                            className="rounded-lg border border-[#d9ceb8] bg-white px-3 py-1.5 text-xs font-semibold text-[#5a4635] cursor-pointer"
                          >
                            Batal
                          </button>
                        </div>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setReadingTargetId(log.id);
                          setReadingDate(todayIsoDate());
                          setReadingMoisture('');
                          setReadingNote('');
                          setFormError('');
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 cursor-pointer"
                      >
                        <Plus className="h-3 w-3" />
                        Catat KA Harian
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl bg-white dark:bg-slate-900 shadow-xl border border-[#e7dfcf] overflow-hidden my-auto">
            <div className="flex items-center justify-between border-b border-[#efe7d8] px-5 py-3.5">
              <h4 className="text-sm font-bold text-[#2f2118]">
                {editingId ? 'Edit Batch Pasca-Panen' : 'Tambah Batch Pasca-Panen'}
              </h4>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="rounded-lg p-1 text-[#6d5948] hover:bg-[#f3ede2] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSaveBatch} className="p-5 space-y-3.5 max-h-[80vh] overflow-y-auto">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Kode Batch *</label>
                  <input
                    type="text"
                    required
                    value={batchCode}
                    onChange={(e) => setBatchCode(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Tanggal Mulai *</label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Metode Olah</label>
                  <select
                    value={processMethod}
                    onChange={(e) => setProcessMethod(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] bg-white px-3 py-2 text-xs"
                  >
                    <option value="full_washed">Full Washed</option>
                    <option value="honey">Honey</option>
                    <option value="natural">Natural</option>
                    <option value="semi_washed">Semi Washed</option>
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Metode Fermentasi</label>
                  <select
                    value={fermentationMethod}
                    onChange={(e) => setFermentationMethod(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] bg-white px-3 py-2 text-xs"
                  >
                    {Object.entries(FERMENTATION_METHOD_LABELS).map(([val, lbl]) => (
                      <option key={val} value={val}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Durasi Fermentasi (jam)</label>
                  <input
                    type="number"
                    min="0"
                    max="720"
                    value={fermentationHours}
                    onChange={(e) => setFermentationHours(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Status Tahap</label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as PostHarvestStatus)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] bg-white px-3 py-2 text-xs"
                  >
                    {Object.entries(POST_HARVEST_STATUS_LABELS).map(([val, lbl]) => (
                      <option key={val} value={val}>
                        {lbl}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Berat Awal Basah (kg) *</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0.1"
                    required
                    value={initialWetKg}
                    onChange={(e) => setInitialWetKg(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Kadar Air Awal (%) *</label>
                  <input
                    type="number"
                    step="0.1"
                    min="5"
                    max="90"
                    required
                    value={initialMoisturePercent}
                    onChange={(e) => setInitialMoisturePercent(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Tautkan Catatan Panen</label>
                  <select
                    value={linkedHarvestId}
                    onChange={(e) => setLinkedHarvestId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] bg-white px-3 py-2 text-xs"
                  >
                    <option value="">(Opsional)</option>
                    {harvests.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.date} — {h.cherryKg} kg ({h.processMethod})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Berat Gabah Kering HS (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={finalParchmentKg}
                    onChange={(e) => setFinalParchmentKg(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Green Bean Masuk Gudang (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={storedGreenBeanKg}
                    onChange={(e) => setStoredGreenBeanKg(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Green Bean Setelah Simpan (kg)</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    value={afterStorageGreenBeanKg}
                    onChange={(e) => setAfterStorageGreenBeanKg(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] px-3 py-2 text-xs"
                  />
                </div>
                <div>
                  <label className="text-[11px] font-bold text-[#4d3c2e]">Lama Simpan Gudang (hari)</label>
                  <input
                    type="number"
                    min="0"
                    value={storageDays}
                    onChange={(e) => setStorageDays(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[#d9ceb8] px-3 py-2 text-xs"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] font-bold text-[#4d3c2e]">Suhu (°C)</label>
                    <input
                      type="number"
                      step="0.5"
                      value={storageTempC}
                      onChange={(e) => setStorageTempC(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#d9ceb8] px-2.5 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-[#4d3c2e]">RH (%)</label>
                    <input
                      type="number"
                      step="1"
                      value={storageHumidityPct}
                      onChange={(e) => setStorageHumidityPct(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-[#d9ceb8] px-2.5 py-2 text-xs"
                    />
                  </div>
                </div>
              </div>
              <div>
                <label className="text-[11px] font-bold text-[#4d3c2e]">Catatan Batch</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[#d9ceb8] px-3 py-2 text-xs"
                />
              </div>
              {formError && <p className="text-xs font-semibold text-rose-700">{formError}</p>}
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="rounded-xl border border-[#d9ceb8] px-4 py-2 text-xs font-semibold text-[#5a4635] cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-[#4a3222] px-4 py-2 text-xs font-bold text-white hover:bg-[#3a2619] disabled:opacity-60 cursor-pointer"
                >
                  {saving ? 'Menyimpan...' : 'Simpan Batch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
