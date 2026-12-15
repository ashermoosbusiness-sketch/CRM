import React, { useMemo, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { fuzzyScore } from '../../utils/format';
import { BottomSheet } from './BottomSheet';

export interface SearchSelectOption {
  value: string;
  label: string;
  subtitle?: string;
  badge?: string;
  badgeTone?: 'blue' | 'orange' | 'green' | 'neutral';
  group?: string;
}

interface SearchableSelectProps {
  label: string;
  placeholder?: string;
  options: SearchSelectOption[];
  value: string;
  onChange: (value: string) => void;
  recents?: string[];
  allowCustom?: boolean;
  customLabel?: (query: string) => string;
  filterTabs?: { key: string; label: string }[];
}

const BADGE_CLASSES: Record<NonNullable<SearchSelectOption['badgeTone']>, string> = {
  blue: 'bg-[#007AFF]/12 text-[#007AFF]',
  orange: 'bg-[#FF9500]/14 text-[#C97000] dark:text-[#FF9F0A]',
  green: 'bg-[#34C759]/14 text-[#248A3D] dark:text-[#34C759]',
  neutral: 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]',
};

export const SearchableSelect: React.FC<SearchableSelectProps> = ({
  label,
  placeholder = 'Select',
  options,
  value,
  onChange,
  recents = [],
  allowCustom = false,
  customLabel,
  filterTabs,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeTab, setActiveTab] = useState<string>('all');

  const selectedOption = options.find((o) => o.value === value);
  const displayValue = selectedOption?.label || (value ? value : '');

  const scopedOptions = useMemo(() => {
    if (!filterTabs || activeTab === 'all') return options;
    return options.filter((o) => o.group === activeTab);
  }, [activeTab, filterTabs, options]);

  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) {
      // Recents first, then alphabetical
      const recentSet = new Set(recents);
      const recentOpts = scopedOptions.filter((o) => recentSet.has(o.value) || recentSet.has(o.label));
      const restOpts = scopedOptions.filter((o) => !recentSet.has(o.value) && !recentSet.has(o.label));
      return { recent: recentOpts, rest: restOpts };
    }

    const scored = scopedOptions
      .map((o) => ({
        option: o,
        score: Math.max(fuzzyScore(q, o.label), o.subtitle ? fuzzyScore(q, o.subtitle) * 0.7 : -1),
      }))
      .filter((item) => item.score >= 0)
      .sort((a, b) => b.score - a.score)
      .map((item) => item.option);

    return { recent: [], rest: scored };
  }, [scopedOptions, query, recents]);

  const handleClose = () => {
    setOpen(false);
    setQuery('');
    setActiveTab('all');
  };

  const handleSelect = (val: string) => {
    onChange(val);
    handleClose();
  };

  const renderOptionBadge = (opt: SearchSelectOption) => {
    if (!opt.badge) return null;
    const toneClass = BADGE_CLASSES[opt.badgeTone ?? 'neutral'];
    return (
      <span
        className={`shrink-0 px-2 py-0.5 rounded-[6px] text-[11px] font-semibold leading-[15px] ${toneClass}`}
      >
        {opt.badge}
      </span>
    );
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full min-h-[48px] px-3.5 py-2.5 rounded-[12px] bg-[var(--bg-secondary)] flex items-center justify-between gap-2 text-left transition-colors hover:bg-[var(--bg-tertiary)] focus-visible:outline-2 focus-visible:outline-[#007AFF]"
      >
        <div className="min-w-0 flex-1">
          <div className="text-[12px] leading-[16px] text-[var(--text-secondary)]">{label}</div>
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`text-[16px] leading-[21px] truncate ${
                displayValue ? 'text-[var(--text-primary)] font-medium' : 'text-[var(--text-tertiary)]'
              }`}
            >
              {displayValue || placeholder}
            </span>
            {selectedOption && renderOptionBadge(selectedOption)}
          </div>
        </div>
        <ChevronDown className="w-4 h-4 text-[var(--text-tertiary)] shrink-0" strokeWidth={2} />
      </button>

      <BottomSheet
        open={open}
        onClose={handleClose}
        title={label}
        height="large"
      >
        <div className="space-y-4">
          <div className="relative">
            <Search
              className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3.5 top-1/2 -translate-y-1/2"
              strokeWidth={1.75}
            />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={`Search ${label.toLowerCase()}`}
              className="w-full h-[44px] pl-10 pr-3.5 rounded-[12px] bg-[var(--bg-secondary)] text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)] focus:outline-2 focus:outline-[#007AFF]"
            />
          </div>

          {filterTabs && filterTabs.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
              {filterTabs.map((ft) => {
                const active = activeTab === ft.key;
                return (
                  <button
                    key={ft.key}
                    type="button"
                    onClick={() => setActiveTab(ft.key)}
                    className={`h-[34px] px-3.5 rounded-[9px] text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                      active
                        ? 'bg-[#007AFF] text-white'
                        : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {ft.label}
                  </button>
                );
              })}
            </div>
          )}

          {filtered.recent.length > 0 && (
            <div>
              <div className="px-1 pb-1.5 text-[13px] font-medium text-[var(--text-secondary)]">
                Recent
              </div>
              <div className="rounded-[14px] hairline-all overflow-hidden divide-y-[0.5px] divide-[var(--separator)]">
                {filtered.recent.map((opt) => (
                  <button
                    key={`rec-${opt.value}`}
                    type="button"
                    onClick={() => handleSelect(opt.value)}
                    className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[16px] text-[var(--text-primary)] truncate">
                          {opt.label}
                        </span>
                        {renderOptionBadge(opt)}
                      </div>
                      {opt.subtitle && (
                        <div className="text-[13px] text-[var(--text-secondary)] truncate">
                          {opt.subtitle}
                        </div>
                      )}
                    </div>
                    {value === opt.value && <Check className="w-4 h-4 text-[#007AFF] shrink-0" />}
                  </button>
                ))}
              </div>
            </div>
          )}

          {filtered.rest.length > 0 ? (
            <div>
              {filtered.recent.length > 0 && (
                <div className="px-1 pb-1.5 text-[13px] font-medium text-[var(--text-secondary)]">
                  All
                </div>
              )}
              <div className="rounded-[14px] hairline-all overflow-hidden divide-y-[0.5px] divide-[var(--separator)]">
                {filtered.rest.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => handleSelect(opt.value)}
                    className="w-full min-h-[48px] px-4 py-2.5 flex items-center justify-between gap-3 text-left bg-[var(--bg-surface)] hover:bg-[var(--bg-secondary)]"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="text-[16px] text-[var(--text-primary)] truncate">
                          {opt.label}
                        </span>
                        {renderOptionBadge(opt)}
                      </div>
                      {opt.subtitle && (
                        <div className="text-[13px] text-[var(--text-secondary)] truncate">
                          {opt.subtitle}
                        </div>
                      )}
                    </div>
                    {value === opt.value && <Check className="w-4 h-4 text-[#007AFF] shrink-0" />}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            !allowCustom && (
              <p className="text-center py-8 text-[15px] text-[var(--text-secondary)]">
                {query.trim() ? `No matches for “${query}”` : 'Nothing in this list yet'}
              </p>
            )
          )}

          {allowCustom && query.trim() && (
            <button
              type="button"
              onClick={() => handleSelect(query.trim())}
              className="w-full min-h-[48px] px-4 py-3 rounded-[12px] bg-[#007AFF]/10 text-[#007AFF] text-[16px] font-medium text-left"
            >
              {customLabel ? customLabel(query.trim()) : `Use “${query.trim()}”`}
            </button>
          )}
        </div>
      </BottomSheet>
    </>
  );
};
