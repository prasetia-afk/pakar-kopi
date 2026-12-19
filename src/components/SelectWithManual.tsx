import React, { useEffect, useRef, useState } from 'react';

export interface SelectOption {
  value: string;
  label: string;
}

export const MANUAL_SELECT_SENTINEL = '__manual__';

interface SelectWithManualProps {
  id?: string;
  ariaLabel?: string;
  value: string;
  options: SelectOption[];
  onChange: (nextValue: string) => void;
  manualOptionLabel?: string;
  manualPlaceholder?: string;
  maxLength?: number;
  className?: string;
  inputClassName?: string;
  required?: boolean;
  /** Optional default value when entering manual mode from a preset */
  defaultManualValue?: string;
  /** Optional hint shown under the manual input */
  manualHint?: string;
}

/**
 * Accessible dropdown selector that always provides an "Isi manual..." option
 * so users can record real field values outside the preset list.
 * Also auto-switches to manual mode when editing a saved non-preset value.
 */
export const SelectWithManual: React.FC<SelectWithManualProps> = ({
  id,
  ariaLabel,
  value,
  options,
  onChange,
  manualOptionLabel = 'Isi manual (lainnya)...',
  manualPlaceholder = 'Ketik nilai sesuai kondisi lapangan',
  maxLength = 60,
  className = 'w-full min-h-[40px] px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm',
  inputClassName,
  required = false,
  defaultManualValue = '',
  manualHint,
}) => {
  const isPreset = options.some((opt) => opt.value === value);
  const [manualActive, setManualActive] = useState<boolean>(() => !isPreset && value.length > 0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const shouldFocusRef = useRef(false);

  useEffect(() => {
    if (!isPreset && value.length > 0) {
      setManualActive(true);
    }
  }, [isPreset, value]);

  useEffect(() => {
    if (manualActive && shouldFocusRef.current) {
      shouldFocusRef.current = false;
      inputRef.current?.focus();
    }
  }, [manualActive]);

  const showManualInput = manualActive || (!isPreset && value.length > 0);
  const selectValue = showManualInput ? MANUAL_SELECT_SENTINEL : value;

  const handleSelectChange = (next: string) => {
    if (next === MANUAL_SELECT_SENTINEL) {
      shouldFocusRef.current = true;
      setManualActive(true);
      if (isPreset) {
        onChange(defaultManualValue);
      }
      return;
    }
    setManualActive(false);
    onChange(next);
  };

  return (
    <div className="space-y-1.5">
      <select
        id={id}
        aria-label={ariaLabel}
        value={selectValue}
        onChange={(e) => handleSelectChange(e.target.value)}
        className={className}
      >
        {options.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
        <option value={MANUAL_SELECT_SENTINEL}>{manualOptionLabel}</option>
      </select>

      {showManualInput && (
        <div className="space-y-1">
          <input
            ref={inputRef}
            id={id ? `${id}-manual` : undefined}
            aria-label={ariaLabel ? `${ariaLabel} (manual)` : 'Isi manual'}
            type="text"
            required={required}
            maxLength={maxLength}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={manualPlaceholder}
            className={
              inputClassName ||
              `${className} border-[#1B4332]/50 dark:border-emerald-500/50 focus:outline-none focus:ring-2 focus:ring-[#1B4332]/25`
            }
          />
          {manualHint && (
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{manualHint}</p>
          )}
        </div>
      )}
    </div>
  );
};
