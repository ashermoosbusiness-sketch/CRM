import React, { useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';

interface PageHeaderProps {
  title: string;
  backLabel?: string;
  onBack?: () => void;
  rightAction?: React.ReactNode;
  collapseThreshold?: number;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  backLabel,
  onBack,
  rightAction,
  collapseThreshold = 34,
}) => {
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      setCollapsed(window.scrollY > collapseThreshold);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [collapseThreshold]);

  return (
    <>
      {/* Sticky compact bar */}
      <header
        className={`sticky top-0 z-30 pt-safe transition-colors duration-200 ${
          collapsed || onBack
            ? 'bg-[var(--bar-bg)] backdrop-blur-md hairline-b'
            : 'bg-transparent'
        }`}
      >
        <div className="h-[48px] px-4 flex items-center justify-between gap-2 max-w-[960px] mx-auto">
          <div className="flex items-center min-w-[72px]">
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="min-h-[44px] -ml-2 px-2 inline-flex items-center gap-0.5 text-[#007AFF] text-[17px] font-normal whitespace-nowrap focus-visible:outline-2 focus-visible:outline-[#007AFF]"
              >
                <ChevronLeft className="w-5 h-5 -ml-1" strokeWidth={2.25} />
                <span>{backLabel ?? 'Back'}</span>
              </button>
            )}
          </div>

          <div
            className={`text-[17px] leading-[22px] font-semibold text-[var(--text-primary)] truncate text-center transition-opacity duration-200 ${
              collapsed ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            {title}
          </div>

          <div className="flex items-center justify-end min-w-[72px]">{rightAction}</div>
        </div>
      </header>

      {/* Large title */}
      <div className="px-4 pt-1 pb-3 max-w-[960px] mx-auto">
        <h1
          className={`type-large-title text-[var(--text-primary)] transition-opacity duration-200 ${
            collapsed ? 'opacity-0' : 'opacity-100'
          }`}
        >
          {title}
        </h1>
      </div>
    </>
  );
};
