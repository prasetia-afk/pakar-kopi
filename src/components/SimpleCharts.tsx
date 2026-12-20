import React, { useState } from 'react';
import { formatIdr, formatNumber } from '../utils/formatters';

interface DualBarDatum {
  label: string;
  primary: number;
  secondary?: number;
}

export const DualBarChart: React.FC<{
  data: DualBarDatum[];
  primaryLabel: string;
  secondaryLabel?: string;
  primaryColor?: string;
  secondaryColor?: string;
  isCurrency?: boolean;
  unit?: string;
}> = ({
  data,
  primaryLabel,
  secondaryLabel,
  primaryColor = '#1B4332',
  secondaryColor = '#B58328',
  isCurrency = false,
  unit = '',
}) => {
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null);

  if (data.length === 0) {
    return (
      <div className="h-32 flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
        Belum ada data untuk grafik.
      </div>
    );
  }

  const visibleData = data.slice(-8);
  const maxVal = Math.max(
    1,
    ...visibleData.flatMap((d) => [Math.abs(d.primary), Math.abs(d.secondary || 0)])
  );
  const hasNegativePrimary = visibleData.some((d) => d.primary < 0);
  const selectedDatum = selectedLabel
    ? visibleData.find((d) => d.label === selectedLabel) || null
    : null;

  const formatValue = (val: number): string =>
    isCurrency ? formatIdr(val) : `${formatNumber(val, 1)} ${unit}`.trim();

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: primaryColor }} />
          {primaryLabel}
        </span>
        {hasNegativePrimary && (
          <span className="inline-flex items-center gap-1.5 text-red-600 dark:text-rose-400">
            <span className="w-2.5 h-2.5 rounded-sm inline-block bg-red-600" />
            Rugi / Defisit
          </span>
        )}
        {secondaryLabel && (
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm inline-block" style={{ backgroundColor: secondaryColor }} />
            {secondaryLabel}
          </span>
        )}
      </div>

      {selectedDatum ? (
        <div
          role="status"
          aria-live="polite"
          className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono tabular-nums"
        >
          <span className="font-bold text-slate-900 dark:text-white">{selectedDatum.label}</span>
          <div className="flex flex-wrap items-center gap-3">
            <span className={selectedDatum.primary < 0 ? 'text-red-600 dark:text-rose-400 font-semibold' : 'text-slate-700 dark:text-slate-200'}>
              {selectedDatum.primary < 0 ? 'Rugi / Defisit' : primaryLabel}:{' '}
              <strong>{formatValue(selectedDatum.primary)}</strong>
            </span>
            {selectedDatum.secondary !== undefined && secondaryLabel && (
              <span className="text-slate-700 dark:text-slate-200">
                {secondaryLabel}: <strong>{formatValue(selectedDatum.secondary)}</strong>
              </span>
            )}
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-slate-400 dark:text-slate-500">
          Ketuk kolom bulan pada grafik untuk melihat angka detail.
        </p>
      )}

      <div className="grid gap-1.5 sm:gap-2" style={{ gridTemplateColumns: `repeat(${Math.min(visibleData.length, 8)}, minmax(0, 1fr))` }}>
        {visibleData.map((item) => {
          const isNeg = item.primary < 0;
          const isSelected = selectedDatum?.label === item.label;
          const pHeight =
            item.primary === 0 ? 0 : Math.max(4, Math.round((Math.abs(item.primary) / maxVal) * 100));
          const sHeight =
            item.secondary !== undefined && item.secondary !== 0
              ? Math.max(4, Math.round((Math.abs(item.secondary) / maxVal) * 100))
              : 0;
          const formattedPrimary = formatValue(item.primary);
          const ariaParts = [
            `${item.label}: ${isNeg ? 'Rugi / Defisit' : primaryLabel} ${formattedPrimary}`,
          ];
          if (item.secondary !== undefined && secondaryLabel) {
            ariaParts.push(`${secondaryLabel} ${formatValue(item.secondary)}`);
          }

          return (
            <button
              key={item.label}
              type="button"
              aria-pressed={isSelected}
              aria-label={ariaParts.join(', ')}
              title={ariaParts.join(' · ')}
              onClick={() => setSelectedLabel((prev) => (prev === item.label ? null : item.label))}
              className={`flex flex-col items-center gap-1 rounded-lg px-0.5 pt-1 pb-0.5 transition-colors focus:outline-none focus:ring-2 focus:ring-[#1B4332]/40 dark:focus:ring-emerald-400/40 ${
                isSelected
                  ? 'bg-emerald-50/90 dark:bg-emerald-950/40 ring-1 ring-[#1B4332]/40 dark:ring-emerald-500/50'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              <div className="w-full h-24 sm:h-28 flex items-end justify-center gap-1 border-b border-slate-200 dark:border-slate-800 pb-1">
                <div
                  className="w-3.5 sm:w-4 rounded-t transition-all duration-200"
                  style={{
                    height: `${pHeight}%`,
                    backgroundColor: isNeg ? '#DC2626' : primaryColor,
                  }}
                />
                {item.secondary !== undefined && (
                  <div
                    className="w-3.5 sm:w-4 rounded-t transition-all duration-200"
                    style={{ height: `${sHeight}%`, backgroundColor: secondaryColor }}
                  />
                )}
              </div>
              <span
                className={`text-[11px] font-mono tabular-nums truncate max-w-full ${
                  isSelected
                    ? 'text-[#1B4332] dark:text-emerald-300 font-bold'
                    : isNeg
                      ? 'text-red-600 dark:text-rose-400 font-semibold'
                      : 'text-slate-500 dark:text-slate-400'
                }`}
              >
                {item.label}
              </span>
            </button>
          );
        })}
      </div>

      {data.length > 8 && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Menampilkan 8 bulan terakhir dari {data.length} bulan.
        </p>
      )}
    </div>
  );
};

