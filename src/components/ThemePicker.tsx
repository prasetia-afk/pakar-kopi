import React, { useEffect, useRef, useState } from 'react';
import { Check, Moon, Palette, Sun, X } from 'lucide-react';
import {
  THEME_STYLES,
  getThemeStyleDefinition,
  type ThemeMode,
  type ThemeStyleId,
} from '../domain/themeEngine';

interface ThemePickerProps {
  themeStyle: ThemeStyleId;
  themeMode: ThemeMode;
  onChangeStyle: (style: ThemeStyleId) => void;
  onChangeMode: (mode: ThemeMode) => void;
  /** Render inline inside a dropdown menu instead of as a header trigger + popover */
  inline?: boolean;
  onAfterSelect?: () => void;
}

export const ThemePicker: React.FC<ThemePickerProps> = ({
  themeStyle,
  themeMode,
  onChangeStyle,
  onChangeMode,
  inline = false,
  onAfterSelect,
}) => {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const activeDef = getThemeStyleDefinition(themeStyle);

  useEffect(() => {
    if (inline || !open) return;
    const onOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [inline, open]);

  const panelContent = (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
            Tema Tampilan
          </p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            3 gaya berbeda · terang &amp; gelap
          </p>
        </div>
        {!inline && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Tutup pemilih tema"
            className="w-7 h-7 rounded-md flex items-center justify-center text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        )}
      </div>

      {/* Mode Terang / Gelap Segmented Switch */}
      <div
        role="group"
        aria-label="Mode pencahayaan tema"
        className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800"
      >
        <button
          type="button"
          onClick={() => onChangeMode('light')}
          aria-pressed={themeMode === 'light'}
          className={`min-h-[30px] px-2 py-1 rounded-md text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors ${
            themeMode === 'light'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
          }`}
        >
          <Sun className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
          <span>Terang</span>
        </button>
        <button
          type="button"
          onClick={() => onChangeMode('dark')}
          aria-pressed={themeMode === 'dark'}
          className={`min-h-[30px] px-2 py-1 rounded-md text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors ${
            themeMode === 'dark'
              ? 'bg-slate-900 text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
          }`}
        >
          <Moon className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
          <span>Gelap</span>
        </button>
      </div>

      {/* 3 Distinct Theme Style Cards with Live Miniature Preview */}
      <div className="space-y-1.5">
        {THEME_STYLES.map((theme) => {
          const isActive = theme.id === themeStyle;
          const swatch = themeMode === 'dark' ? theme.dark : theme.light;
          return (
            <button
              key={theme.id}
              type="button"
              onClick={() => {
                onChangeStyle(theme.id);
                if (onAfterSelect) onAfterSelect();
              }}
              aria-pressed={isActive}
              style={{
                borderColor: isActive ? swatch.primary : undefined,
              }}
              className={`w-full text-left rounded-lg border p-2 transition-colors flex items-center gap-2.5 ${
                isActive
                  ? 'border-2 bg-slate-50/90 dark:bg-slate-800/80'
                  : 'border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800/50'
              }`}
            >
              {/* Miniature live UI preview tile */}
              <div
                aria-hidden="true"
                className="w-12 h-11 rounded-md shrink-0 overflow-hidden border flex flex-col"
                style={{
                  backgroundColor: swatch.canvas,
                  borderColor: swatch.border,
                }}
              >
                <div className="h-2.5 w-full" style={{ backgroundColor: swatch.primary }} />
                <div className="flex-1 p-1 flex flex-col justify-between">
                  <div
                    className="h-3 rounded-[2px] border flex items-center px-1 gap-1"
                    style={{
                      backgroundColor: swatch.surface,
                      borderColor: swatch.border,
                    }}
                  >
                    <span
                      className="w-2 h-1 rounded-full"
                      style={{ backgroundColor: swatch.primary }}
                    />
                    <span
                      className="flex-1 h-1 rounded-full opacity-35"
                      style={{ backgroundColor: swatch.ink }}
                    />
                  </div>
                  <div className="flex items-center gap-1">
                    <span
                      className="w-3 h-1.5 rounded-[1px]"
                      style={{ backgroundColor: swatch.accent }}
                    />
                    <span
                      className="w-2 h-1.5 rounded-[1px] opacity-40"
                      style={{ backgroundColor: swatch.ink }}
                    />
                  </div>
                </div>
              </div>

              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {theme.name}
                  </span>
                  {isActive && (
                    <span
                      className="w-4 h-4 rounded-full flex items-center justify-center shrink-0"
                      style={{ backgroundColor: swatch.primary }}
                    >
                      <Check
                        className="w-2.5 h-2.5"
                        style={{ color: themeMode === 'dark' ? '#0F172A' : '#FFFFFF' }}
                        aria-hidden="true"
                      />
                    </span>
                  )}
                </div>
                <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400 line-clamp-2">
                  {theme.tagline}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-slate-400">
                  {theme.typographyLabel}
                  <span aria-hidden="true"> · </span>
                  {theme.densityLabel}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );

  if (inline) {
    return (
      <div className="px-2 py-1.5 border-y border-slate-100 dark:border-slate-800">
        {panelContent}
      </div>
    );
  }

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`Pilih tema tampilan (aktif: ${activeDef.name})`}
        title={`Tema: ${activeDef.name}`}
        className="min-h-[38px] px-2 lg:px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0"
      >
        <Palette className="w-4 h-4 text-[#1B4332] dark:text-emerald-400" aria-hidden="true" />
        <span className="hidden xl:inline">{activeDef.shortName}</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Pemilih Tema Tampilan"
          className="fixed inset-x-3 top-16 sm:inset-x-auto sm:absolute sm:right-0 sm:top-auto sm:mt-2 sm:w-80 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl p-3 z-50"
        >
          {panelContent}
        </div>
      )}
    </div>
  );
};
