import React from 'react';
import { Minus, Plus } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';

interface StepperProps {
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  formatValue?: (value: number) => string;
  label?: string;
}

export const Stepper: React.FC<StepperProps> = ({
  value,
  onChange,
  min = 0,
  max = 100000,
  step = 1,
  formatValue,
  label,
}) => {
  const canDec = value - step >= min;
  const canInc = value + step <= max;

  const update = (next: number) => {
    const clamped = Math.min(max, Math.max(min, next));
    triggerHaptic('light');
    onChange(clamped);
  };

  return (
    <div className="inline-flex items-center gap-3">
      {formatValue && (
        <span className="text-[17px] leading-[22px] font-semibold tabular-nums text-[var(--text-primary)] min-w-[64px] text-right">
          {formatValue(value)}
        </span>
      )}
      <div
        className="inline-flex items-center rounded-[10px] bg-[var(--bg-secondary)] hairline-all overflow-hidden"
        aria-label={label}
      >
        <button
          type="button"
          onClick={() => update(value - step)}
          disabled={!canDec}
          aria-label="Decrease"
          className="w-11 h-11 flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] active:bg-[var(--bg-tertiary)] disabled:opacity-30 transition-colors"
        >
          <Minus className="w-4 h-4" strokeWidth={2} />
        </button>
        <div className="w-[0.5px] h-6 bg-[var(--separator)]" />
        <button
          type="button"
          onClick={() => update(value + step)}
          disabled={!canInc}
          aria-label="Increase"
          className="w-11 h-11 flex items-center justify-center text-[var(--text-primary)] hover:bg-[var(--bg-tertiary)] active:bg-[var(--bg-tertiary)] disabled:opacity-30 transition-colors"
        >
          <Plus className="w-4 h-4" strokeWidth={2} />
        </button>
      </div>
    </div>
  );
};
