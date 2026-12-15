import React from 'react';
import { triggerHaptic } from '../../utils/haptics';

export interface ChipOption<T extends string> {
  value: T;
  label: string;
  sublabel?: string;
}

interface SingleChipProps<T extends string> {
  mode?: 'single';
  options: ChipOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  className?: string;
}

interface MultiChipProps<T extends string> {
  mode: 'multi';
  options: ChipOption<T>[];
  value: T[];
  onChange: (value: T[]) => void;
  className?: string;
}

type SelectableChipsProps<T extends string> = SingleChipProps<T> | MultiChipProps<T>;

export function SelectableChips<T extends string>(props: SelectableChipsProps<T>) {
  const { options, className = '' } = props;

  const isSelected = (val: T) => {
    if (props.mode === 'multi') {
      return props.value.includes(val);
    }
    return props.value === val;
  };

  const handleToggle = (val: T) => {
    triggerHaptic('light');
    if (props.mode === 'multi') {
      const next = props.value.includes(val)
        ? props.value.filter((v) => v !== val)
        : [...props.value, val];
      props.onChange(next);
    } else {
      props.onChange(val);
    }
  };

  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {options.map((opt) => {
        const selected = isSelected(opt.value);
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={selected}
            onClick={() => handleToggle(opt.value)}
            className={`min-h-[44px] px-3.5 py-2 rounded-[12px] text-[15px] leading-[20px] font-medium whitespace-nowrap shrink-0 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#007AFF] ${
              selected
                ? 'bg-[#007AFF] text-white'
                : 'bg-[var(--bg-secondary)] text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)]'
            }`}
          >
            <span>{opt.label}</span>
            {opt.sublabel && (
              <span
                className={`ml-1.5 text-[13px] ${
                  selected ? 'text-white/80' : 'text-[var(--text-secondary)]'
                }`}
              >
                {opt.sublabel}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
