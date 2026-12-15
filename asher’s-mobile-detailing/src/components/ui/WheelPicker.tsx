import React, { useEffect, useMemo, useRef } from 'react';
import { triggerHaptic } from '../../utils/haptics';

interface WheelColumnProps {
  items: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  ariaLabel?: string;
}

const ITEM_HEIGHT = 40;

export const WheelColumn: React.FC<WheelColumnProps> = ({
  items,
  value,
  onChange,
  ariaLabel,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null);
  const timerRef = useRef<number | null>(null);
  const isProgrammaticRef = useRef(false);

  const selectedIndex = Math.max(
    0,
    items.findIndex((i) => i.value === value),
  );

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const targetTop = selectedIndex * ITEM_HEIGHT;
    if (Math.abs(el.scrollTop - targetTop) > 2) {
      isProgrammaticRef.current = true;
      el.scrollTo({ top: targetTop, behavior: 'smooth' });
      window.setTimeout(() => {
        isProgrammaticRef.current = false;
      }, 220);
    }
  }, [selectedIndex]);

  const handleScroll = () => {
    if (isProgrammaticRef.current) return;
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      const el = scrollRef.current;
      if (!el) return;
      const idx = Math.min(items.length - 1, Math.max(0, Math.round(el.scrollTop / ITEM_HEIGHT)));
      const item = items[idx];
      if (item && item.value !== value) {
        triggerHaptic('light');
        onChange(item.value);
      }
    }, 80);
  };

  return (
    <div className="relative h-[160px] flex-1 overflow-hidden select-none">
      {/* Center selection highlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1 right-1 top-1/2 -translate-y-1/2 h-[40px] rounded-[10px] bg-[var(--bg-secondary)]"
      />
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        aria-label={ariaLabel}
        role="listbox"
        className="relative z-10 h-full overflow-y-auto snap-y snap-mandatory no-scrollbar py-[60px]"
      >
        {items.map((item) => {
          const active = item.value === value;
          return (
            <button
              key={item.value}
              type="button"
              role="option"
              aria-selected={active}
              onClick={() => {
                triggerHaptic('light');
                onChange(item.value);
              }}
              style={{ height: ITEM_HEIGHT }}
              className={`w-full flex items-center justify-center snap-center tabular-nums transition-colors ${
                active
                  ? 'text-[19px] font-semibold text-[var(--text-primary)]'
                  : 'text-[16px] font-normal text-[var(--text-tertiary)]'
              }`}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
};

interface TimeWheelPickerProps {
  value: string; // HH:mm
  onChange: (value: string) => void;
  minHour?: number;
  maxHour?: number;
  label?: string;
}

export const TimeWheelPicker: React.FC<TimeWheelPickerProps> = ({
  value,
  onChange,
  minHour = 6,
  maxHour = 19,
  label,
}) => {
  const [rawH, rawM] = value.split(':');
  const hour = rawH ?? '08';
  const minute = String(Math.round((parseInt(rawM ?? '0', 10) || 0) / 5) * 5 % 60).padStart(2, '0');

  const hours = useMemo(
    () =>
      Array.from({ length: maxHour - minHour + 1 }, (_, i) => {
        const h = String(minHour + i).padStart(2, '0');
        return { value: h, label: h };
      }),
    [minHour, maxHour],
  );

  const minutes = useMemo(
    () =>
      Array.from({ length: 12 }, (_, i) => {
        const m = String(i * 5).padStart(2, '0');
        return { value: m, label: m };
      }),
    [],
  );

  return (
    <div className="bg-[var(--bg-surface)] rounded-[14px] hairline-all px-2 py-1">
      {label && (
        <div className="px-2 pt-1.5 text-[13px] text-[var(--text-secondary)]">{label}</div>
      )}
      <div className="flex items-center">
        <WheelColumn
          items={hours}
          value={hour}
          onChange={(h) => onChange(`${h}:${minute}`)}
          ariaLabel="Hour"
        />
        <span className="text-[19px] font-semibold text-[var(--text-primary)] px-1">:</span>
        <WheelColumn
          items={minutes}
          value={minute}
          onChange={(m) => onChange(`${hour}:${m}`)}
          ariaLabel="Minute"
        />
      </div>
    </div>
  );
};

interface DurationWheelPickerProps {
  value: number; // minutes in 5-min steps
  onChange: (minutes: number) => void;
  min?: number;
  max?: number;
  label?: string;
}

export const DurationWheelPicker: React.FC<DurationWheelPickerProps> = ({
  value,
  onChange,
  min = 15,
  max = 240,
  label,
}) => {
  const snapped = Math.min(max, Math.max(min, Math.round(value / 5) * 5));
  const options = useMemo(() => {
    const arr: { value: string; label: string }[] = [];
    for (let m = min; m <= max; m += 5) {
      const hrs = Math.floor(m / 60);
      const mins = m % 60;
      const text = hrs === 0 ? `${mins} min` : mins === 0 ? `${hrs} h` : `${hrs} h ${mins} min`;
      arr.push({ value: String(m), label: text });
    }
    return arr;
  }, [min, max]);

  return (
    <div className="bg-[var(--bg-surface)] rounded-[14px] hairline-all px-2 py-1">
      {label && (
        <div className="px-2 pt-1.5 text-[13px] text-[var(--text-secondary)]">{label}</div>
      )}
      <WheelColumn
        items={options}
        value={String(snapped)}
        onChange={(v) => onChange(parseInt(v, 10))}
        ariaLabel={label ?? 'Duration'}
      />
    </div>
  );
};

interface DateWheelPickerProps {
  value: string; // YYYY-MM-DD
  onChange: (dateISO: string) => void;
  daysAhead?: number;
  daysBack?: number;
  label?: string;
}

export const DateWheelPicker: React.FC<DateWheelPickerProps> = ({
  value,
  onChange,
  daysAhead = 60,
  daysBack = 7,
  label,
}) => {
  const dates = useMemo(() => {
    const arr: { value: string; label: string }[] = [];
    const base = new Date();
    for (let offset = -daysBack; offset <= daysAhead; offset++) {
      const d = new Date(base.getTime() + offset * 86400000);
      const iso = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Johannesburg',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(d);
      const friendly =
        offset === 0
          ? 'Today'
          : offset === 1
          ? 'Tomorrow'
          : new Intl.DateTimeFormat('en-ZA', {
              timeZone: 'Africa/Johannesburg',
              weekday: 'short',
              day: 'numeric',
              month: 'short',
            }).format(d);
      arr.push({ value: iso, label: friendly });
    }
    return arr;
  }, [daysAhead, daysBack]);

  return (
    <div className="bg-[var(--bg-surface)] rounded-[14px] hairline-all px-2 py-1">
      {label && (
        <div className="px-2 pt-1.5 text-[13px] text-[var(--text-secondary)]">{label}</div>
      )}
      <WheelColumn
        items={dates}
        value={dates.some((d) => d.value === value) ? value : dates[daysBack]?.value ?? dates[0].value}
        onChange={onChange}
        ariaLabel={label ?? 'Date'}
      />
    </div>
  );
};
