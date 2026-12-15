import React from 'react';

interface StatProps {
  value: string | number;
  label: string;
  delta?: string;
  deltaTone?: 'positive' | 'negative' | 'neutral';
}

export const Stat: React.FC<StatProps> = ({
  value,
  label,
  delta,
  deltaTone = 'neutral',
}) => {
  const deltaColor =
    deltaTone === 'positive'
      ? 'text-[#34C759]'
      : deltaTone === 'negative'
      ? 'text-[#FF3B30]'
      : 'text-[var(--text-secondary)]';

  return (
    <div className="flex flex-col">
      <div className="type-title-1 tabular-nums text-[var(--text-primary)]">{value}</div>
      <div className="flex items-center gap-2 mt-0.5">
        <span className="type-footnote text-[var(--text-secondary)]">{label}</span>
        {delta && (
          <span className={`type-footnote font-medium tabular-nums ${deltaColor}`}>
            {delta}
          </span>
        )}
      </div>
    </div>
  );
};
