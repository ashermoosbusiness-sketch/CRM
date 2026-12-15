import React from 'react';

export type StatusTone = 'blue' | 'green' | 'orange' | 'red' | 'yellow' | 'neutral';

interface StatusBadgeProps {
  label: string;
  tone?: StatusTone;
}

const TONE_DOT: Record<StatusTone, string> = {
  blue: '#007AFF',
  green: '#34C759',
  orange: '#FF9500',
  red: '#FF3B30',
  yellow: '#FFCC00',
  neutral: '#8E8E93',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ label, tone = 'neutral' }) => {
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] leading-[18px] font-medium text-[var(--text-secondary)] whitespace-nowrap">
      <span
        className="w-2 h-2 rounded-full shrink-0"
        style={{ backgroundColor: TONE_DOT[tone] }}
        aria-hidden="true"
      />
      <span>{label}</span>
    </span>
  );
};
