import React from 'react';

interface MoneyInputProps {
  value: number;
  onChange: (value: number) => void;
  label?: string;
  placeholder?: string;
  min?: number;
  max?: number;
}

export const MoneyInput: React.FC<MoneyInputProps> = ({
  value,
  onChange,
  label,
  placeholder = '0',
  min = 0,
  max = 100000,
}) => {
  return (
    <label className="block w-full">
      {label && (
        <span className="block mb-1 text-[13px] leading-[18px] text-[var(--text-secondary)]">
          {label}
        </span>
      )}
      <div className="h-[48px] px-3.5 rounded-[12px] bg-[var(--bg-secondary)] flex items-center gap-1.5 focus-within:outline-2 focus-within:outline-[#007AFF]">
        <span className="text-[17px] font-semibold text-[var(--text-secondary)] select-none">R</span>
        <input
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          value={value === 0 ? '' : value}
          placeholder={placeholder}
          onChange={(e) => {
            const raw = e.target.value;
            if (raw === '') {
              onChange(0);
              return;
            }
            const parsed = parseFloat(raw);
            if (Number.isFinite(parsed)) {
              onChange(Math.min(max, Math.max(min, Math.round(parsed))));
            }
          }}
          className="w-full bg-transparent text-[17px] leading-[22px] font-medium tabular-nums text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-none"
        />
      </div>
    </label>
  );
};
