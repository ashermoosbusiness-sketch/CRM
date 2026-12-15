import React from 'react';
import { triggerHaptic } from '../../utils/haptics';

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label?: string;
  disabled?: boolean;
}

export const Switch: React.FC<SwitchProps> = ({
  checked,
  onChange,
  label,
  disabled = false,
}) => {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => {
        if (!disabled) {
          triggerHaptic('light');
          onChange(!checked);
        }
      }}
      className={`relative inline-flex items-center w-[51px] h-[31px] rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#007AFF] shrink-0 ${
        checked ? 'bg-[#34C759]' : 'bg-[var(--text-tertiary)]/30'
      } ${disabled ? 'opacity-40 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span
        className="inline-block w-[27px] h-[27px] rounded-full bg-white shadow-[0_2px_6px_rgba(0,0,0,0.18)] transition-transform duration-200"
        style={{
          transform: checked ? 'translate3d(22px, 0, 0)' : 'translate3d(2px, 0, 0)',
          transitionTimingFunction: 'var(--ease-ios)',
        }}
      />
    </button>
  );
};
