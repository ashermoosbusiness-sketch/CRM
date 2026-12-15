import React from 'react';
import { ChevronRight } from 'lucide-react';

interface InsetGroupProps {
  header?: string;
  footer?: string;
  children: React.ReactNode;
  className?: string;
}

export const InsetGroup: React.FC<InsetGroupProps> = ({
  header,
  footer,
  children,
  className = '',
}) => {
  return (
    <section className={`w-full ${className}`}>
      {header && (
        <h2 className="px-4 pb-1.5 text-[15px] leading-[20px] font-medium text-[var(--text-secondary)]">
          {header}
        </h2>
      )}
      <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all overflow-hidden divide-y-[0.5px] divide-[var(--separator)]">
        {children}
      </div>
      {footer && (
        <p className="px-4 pt-1.5 text-[13px] leading-[18px] text-[var(--text-secondary)]">
          {footer}
        </p>
      )}
    </section>
  );
};

interface InsetRowProps {
  leadingIcon?: React.ReactNode;
  leadingIconBg?: string;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  trailingValue?: React.ReactNode;
  chevron?: boolean;
  destructive?: boolean;
  onClick?: () => void;
  rightControl?: React.ReactNode;
  className?: string;
}

export const InsetRow: React.FC<InsetRowProps> = ({
  leadingIcon,
  leadingIconBg,
  title,
  subtitle,
  trailingValue,
  chevron = false,
  destructive = false,
  onClick,
  rightControl,
  className = '',
}) => {
  const interactive = Boolean(onClick);
  const Wrapper = interactive ? 'button' : 'div';

  return (
    <Wrapper
      type={interactive ? 'button' : undefined}
      onClick={onClick}
      className={`w-full min-h-[48px] px-4 py-2.5 flex items-center gap-3 text-left bg-[var(--bg-surface)] ${
        interactive
          ? 'cursor-pointer active:bg-[var(--bg-secondary)] hover:bg-[var(--bg-secondary)]/50 transition-colors focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[#007AFF]'
          : ''
      } ${className}`}
    >
      {leadingIcon && (
        <div
          className="w-8 h-8 rounded-[8px] flex items-center justify-center shrink-0"
          style={{
            backgroundColor: leadingIconBg ?? 'rgba(0, 122, 255, 0.12)',
            color: leadingIconBg ? '#FFFFFF' : '#007AFF',
          }}
        >
          {leadingIcon}
        </div>
      )}
      <div className="flex-1 min-w-0">
        <div
          className={`text-[17px] leading-[22px] truncate ${
            destructive ? 'text-[#FF3B30]' : 'text-[var(--text-primary)]'
          }`}
        >
          {title}
        </div>
        {subtitle && (
          <div className="text-[13px] leading-[18px] text-[var(--text-secondary)] truncate mt-0.5">
            {subtitle}
          </div>
        )}
      </div>
      {trailingValue && (
        <div className="text-[15px] leading-[20px] text-[var(--text-secondary)] tabular-nums shrink-0 max-w-[45%] truncate">
          {trailingValue}
        </div>
      )}
      {rightControl && <div className="shrink-0">{rightControl}</div>}
      {chevron && (
        <ChevronRight
          className="w-4 h-4 text-[var(--text-tertiary)] shrink-0"
          strokeWidth={2}
          aria-hidden="true"
        />
      )}
    </Wrapper>
  );
};
