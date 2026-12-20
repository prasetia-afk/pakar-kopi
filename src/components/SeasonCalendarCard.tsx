import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarDays,
  ChevronDown,
  ChevronUp,
  CloudRain,
  Download,
  FlaskConical,
  ShieldAlert,
  Sprout,
} from 'lucide-react';
import type { CoffeeBlock, FertilizationLog, FieldLog, WeatherRegime } from '../types/coffee';
import {
  buildAgronomyIcsCalendar,
  buildSeasonAgronomyCalendar,
  type AgronomyEventKind,
} from '../domain/agronomyCalendarEngine';
import { MONTH_FULL_ID } from '../domain/coopAnalyticsEngine';
import { downloadTextFile, formatShortDate } from '../utils/formatters';
import { sanitizeFilenamePart } from '../utils/xlsxExport';

const MONTH_SHORT_ID = MONTH_FULL_ID.map((m) => m.slice(0, 3));

interface SeasonCalendarCardProps {
  block: CoffeeBlock;
  fertilizations: FertilizationLog[];
  fieldLogs: FieldLog[];
  weatherRegimeOverride?: WeatherRegime;
  defaultOpen?: boolean;
}

const KIND_META: Record<
  AgronomyEventKind,
  { label: string; dot: string; badge: string; icon: React.ComponentType<{ className?: string }> }
> = {
  fertilizer: {
    label: 'Pemupukan',
    dot: 'bg-emerald-600',
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    icon: FlaskConical,
  },
  conflict_wait: {
    label: 'Jeda Bentrok',
    dot: 'bg-amber-600',
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    icon: AlertTriangle,
  },
  opt_recheck: {
    label: 'Cek Ulang OPT',
    dot: 'bg-rose-600',
    badge: 'bg-rose-50 text-rose-800 border-rose-200',
    icon: ShieldAlert,
  },
  phenology: {
    label: 'Fenologi',
    dot: 'bg-sky-600',
    badge: 'bg-sky-50 text-sky-800 border-sky-200',
    icon: Sprout,
  },
  weather_alert: {
    label: 'Cuaca',
    dot: 'bg-indigo-600',
    badge: 'bg-indigo-50 text-indigo-800 border-indigo-200',
    icon: CloudRain,
  },
};

export const SeasonCalendarCard: React.FC<SeasonCalendarCardProps> = ({
  block,
  fertilizations,
  fieldLogs,
  weatherRegimeOverride,
  defaultOpen = false,
}) => {
  const now = new Date();
  const [isOpen, setIsOpen] = useState(defaultOpen);
  const [selectedYear, setSelectedYear] = useState(now.getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(now.getMonth() + 1);

  const calendar = useMemo(
    () =>
      buildSeasonAgronomyCalendar({
        block,
        fertilizations,
        fieldLogs,
        year: selectedYear,
        weatherRegimeOverride,
      }),
    [block, fertilizations, fieldLogs, selectedYear, weatherRegimeOverride]
  );

  const monthEvents = calendar.eventsByMonth[selectedMonth] || [];

  const handleExportIcs = () => {
    const ics = buildAgronomyIcsCalendar(block.blockName, calendar.events);
    const filename = `kalender-agronomi-${sanitizeFilenamePart(block.blockName)}-${selectedYear}.ics`;
    downloadTextFile(filename, ics, 'text/calendar;charset=utf-8');
  };

  const totalAlerts =
    calendar.summaryCounts.conflict_wait +
    calendar.summaryCounts.opt_recheck +
    calendar.summaryCounts.weather_alert;

  return (
    <section className="rounded-2xl border border-[#e7dfcf] bg-white shadow-xs overflow-hidden">
      <button
        type="button"
        onClick={() => setIsOpen((v) => !v)}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-[#faf7f2] transition-colors cursor-pointer"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/70">
            <CalendarDays className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-bold text-[#2f2118]">
                Kalender Musim & Pengingat Agronomi
              </h3>
              {totalAlerts > 0 && (
                <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800">
                  {totalAlerts} Pengingat
                </span>
              )}
            </div>
            <p className="text-[11px] text-[#6d5948] truncate">
              {calendar.ageClassLabel} · {calendar.events.length} agenda tahun {selectedYear}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {isOpen ? (
            <ChevronUp className="h-4 w-4 text-[#6d5948]" />
          ) : (
            <ChevronDown className="h-4 w-4 text-[#6d5948]" />
          )}
        </div>
      </button>

      {isOpen && (
        <div className="border-t border-[#efe7d8] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <label htmlFor="cal-year-select" className="text-xs font-semibold text-[#5a4635]">
                Tahun:
              </label>
              <select
                id="cal-year-select"
                value={selectedYear}
                onChange={(e) => setSelectedYear(Number(e.target.value))}
                className="rounded-lg border border-[#d9ceb8] bg-[#faf7f2] px-2.5 py-1.5 text-xs font-semibold text-[#2f2118]"
              >
                {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((yr) => (
                  <option key={yr} value={yr}>
                    {yr}
                  </option>
                ))}
              </select>
            </div>
            <button
              type="button"
              onClick={handleExportIcs}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 transition-colors cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              Ekspor Google Calendar (.ics)
            </button>
          </div>

          <div className="grid grid-cols-3 sm:grid-cols-6 lg:grid-cols-12 gap-1.5">
            {MONTH_SHORT_ID.map((shortLabel, idx) => {
              const monthNum = idx + 1;
              const items = calendar.eventsByMonth[monthNum] || [];
              const active = selectedMonth === monthNum;
              const hasHigh = items.some((x) => x.priority === 'high');
              return (
                <button
                  key={shortLabel}
                  type="button"
                  onClick={() => setSelectedMonth(monthNum)}
                  className={`flex flex-col items-center justify-between rounded-xl border px-2 py-2 text-center transition-colors cursor-pointer ${
                    active
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : hasHigh
                        ? 'border-amber-300 bg-amber-50/70 text-[#2f2118] hover:bg-amber-50'
                        : 'border-[#e7dfcf] bg-[#faf7f2] text-[#2f2118] hover:bg-[#f2ece0]'
                  }`}
                >
                  <span className="text-[11px] font-bold">{shortLabel}</span>
                  <div className="mt-1.5 flex items-center gap-1">
                    {items.length === 0 ? (
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${active ? 'bg-white/40' : 'bg-[#d4c8b4]'}`}
                      />
                    ) : (
                      items.slice(0, 4).map((ev) => (
                        <span
                          key={ev.id}
                          className={`h-1.5 w-1.5 rounded-full ${
                            active ? 'bg-white' : KIND_META[ev.kind].dot
                          }`}
                        />
                      ))
                    )}
                  </div>
                  <span
                    className={`mt-1 text-[10px] font-semibold ${
                      active ? 'text-emerald-100' : 'text-[#6d5948]'
                    }`}
                  >
                    {items.length}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[10px] font-semibold text-[#5a4635]">
            {(Object.keys(KIND_META) as AgronomyEventKind[]).map((kind) => (
              <span key={kind} className="inline-flex items-center gap-1">
                <span className={`h-2 w-2 rounded-full ${KIND_META[kind].dot}`} />
                {KIND_META[kind].label} ({calendar.summaryCounts[kind]})
              </span>
            ))}
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-bold text-[#2f2118]">
              Agenda Bulan {MONTH_FULL_ID[selectedMonth - 1]} {selectedYear}
            </h4>
            {monthEvents.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[#d9ceb8] bg-[#faf7f2] px-3 py-4 text-center text-xs text-[#6d5948]">
                Tidak ada jadwal khusus atau jeda bentrok pupuk di bulan ini. Lanjutkan pemeliharaan rutin & pantau kelembapan naungan.
              </div>
            ) : (
              <div className="space-y-2">
                {monthEvents.map((ev) => {
                  const meta = KIND_META[ev.kind];
                  const Icon = meta.icon;
                  return (
                    <div
                      key={ev.id}
                      className="flex items-start gap-2.5 rounded-xl border border-[#e7dfcf] bg-[#fcfaf6] p-3"
                    >
                      <div className={`mt-0.5 shrink-0 rounded-lg border p-1.5 ${meta.badge}`}>
                        <Icon className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-[#2f2118]">{ev.title}</span>
                          <span className={`rounded-md border px-1.5 py-0.5 text-[10px] font-bold ${meta.badge}`}>
                            {meta.label}
                          </span>
                        </div>
                        <p className="text-[11px] font-semibold text-[#6d5948]">
                          {formatShortDate(ev.date)}
                        </p>
                        <p className="text-xs text-[#4d3c2e] leading-relaxed">{ev.detail}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
