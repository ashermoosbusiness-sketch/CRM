import React, { useMemo, useState } from 'react';
import { Backpack, Check, Plus, Trash2 } from 'lucide-react';
import { useApp } from '../store/AppContext';
import { getTodayISO } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import type { DayVerdictSummary } from '../utils/weatherAdvice';
import { Button } from './ui';

interface PackListCardProps {
  dayVerdict: DayVerdictSummary;
}

export const PackListCard: React.FC<PackListCardProps> = ({ dayVerdict }) => {
  const {
    state,
    togglePackListItem,
    markPackListReady,
    addPackListBaseItem,
    removePackListBaseItem,
  } = useApp();

  const todayISO = getTodayISO();
  const isReadyToday = state.settings.pack_list_ready_date === todayISO;
  const [expandedWhenReady, setExpandedWhenReady] = useState(false);
  const [editingItems, setEditingItems] = useState(false);
  const [newItemText, setNewItemText] = useState('');

  const checkedToday =
    state.settings.pack_list_checked_date === todayISO ? state.settings.pack_list_checked : [];

  const dynamicItems = useMemo(() => {
    const list: string[] = [
      `${dayVerdict.hydrationBottles} water bottles`,
      ...(dayVerdict.electrolytesSuggested ? ['Electrolytes'] : []),
      ...dayVerdict.gearList,
    ];
    return Array.from(new Set(list));
  }, [dayVerdict.electrolytesSuggested, dayVerdict.gearList, dayVerdict.hydrationBottles]);

  const allItems = useMemo(
    () => Array.from(new Set([...state.settings.pack_list_base_items, ...dynamicItems])),
    [dynamicItems, state.settings.pack_list_base_items],
  );

  const checkedCount = allItems.filter((item) => checkedToday.includes(item)).length;

  if (isReadyToday && !expandedWhenReady) {
    return (
      <button
        type="button"
        onClick={() => setExpandedWhenReady(true)}
        className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--bg-surface)] hairline-all flex items-center justify-between text-left hover:bg-[var(--bg-secondary)]/50 transition-colors"
      >
        <span className="inline-flex items-center gap-2 text-[14px] font-medium text-[#248A3D] dark:text-[#34C759]">
          <Check className="w-4 h-4" strokeWidth={2.5} />
          <span>Pack list ready ({allItems.length} items)</span>
        </span>
        <span className="text-[13px] font-medium text-[#007AFF]">Edit</span>
      </button>
    );
  }

  return (
    <section
      aria-label="Pack list"
      className="bg-[var(--bg-surface)] rounded-[16px] hairline-all p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-[10px] bg-[#007AFF]/12 text-[#007AFF] flex items-center justify-center">
            <Backpack className="w-4 h-4" />
          </div>
          <div>
            <div className="text-[16px] font-semibold text-[var(--text-primary)]">Pack list</div>
            <div className="text-[13px] text-[var(--text-secondary)] tabular-nums">
              {checkedCount} of {allItems.length} packed
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setEditingItems((v) => !v)}
            className="text-[14px] font-medium text-[#007AFF]"
          >
            {editingItems ? 'Done' : 'Edit'}
          </button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {allItems.map((item) => {
          const checked = checkedToday.includes(item);
          const isBase = state.settings.pack_list_base_items.includes(item);
          return (
            <div key={item} className="inline-flex items-center">
              <button
                type="button"
                onClick={() => {
                  triggerHaptic('light');
                  togglePackListItem(item);
                }}
                className={`min-h-[38px] px-3 py-1.5 rounded-[10px] inline-flex items-center gap-1.5 text-[14px] font-medium transition-colors ${
                  checked
                    ? 'bg-[#34C759]/15 text-[#248A3D] dark:text-[#34C759]'
                    : 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                }`}
              >
                {checked && <Check className="w-3.5 h-3.5" strokeWidth={2.5} />}
                <span>{item}</span>
              </button>
              {editingItems && isBase && (
                <button
                  type="button"
                  onClick={() => removePackListBaseItem(item)}
                  aria-label={`Remove ${item}`}
                  className="ml-1 w-7 h-7 rounded-full flex items-center justify-center text-[#FF3B30] hover:bg-[#FF3B30]/10"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          );
        })}
      </div>

      {editingItems && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newItemText.trim()) return;
            addPackListBaseItem(newItemText);
            setNewItemText('');
          }}
          className="flex gap-2 pt-1"
        >
          <input
            type="text"
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            placeholder="Add gear item"
            className="flex-1 h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
          />
          <Button type="submit" variant="tinted" className="!h-[40px] !px-3" icon={<Plus className="w-4 h-4" />}>
            Add
          </Button>
        </form>
      )}

      <div className="flex items-center justify-end gap-2 pt-1">
        {isReadyToday && (
          <Button
            variant="plain"
            className="!h-[38px]"
            onClick={() => setExpandedWhenReady(false)}
          >
            Collapse
          </Button>
        )}
        <Button
          variant="primary"
          className="!h-[42px] !px-4 !text-[15px]"
          onClick={() => {
            triggerHaptic('success');
            markPackListReady();
            setExpandedWhenReady(false);
          }}
        >
          Ready to go
        </Button>
      </div>
    </section>
  );
};
