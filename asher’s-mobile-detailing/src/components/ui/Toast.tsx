import React from 'react';
import { X } from 'lucide-react';
import { useApp } from '../../store/AppContext';

export const Toast: React.FC = () => {
  const { toast, dismissToast } = useApp();
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[86px] md:bottom-6 left-4 right-4 md:left-auto md:right-6 md:w-[360px] z-50 flex items-center justify-between gap-3 px-4 py-3 rounded-[14px] bg-[#1D1D1F] text-white dark:bg-[#2C2C2E]"
      style={{ boxShadow: 'var(--shadow-float)' }}
    >
      <span className="text-[15px] leading-[20px] font-medium truncate">{toast.message}</span>
      <div className="flex items-center gap-2 shrink-0">
        {toast.undo && (
          <button
            type="button"
            onClick={() => {
              toast.undo?.();
              dismissToast();
            }}
            className="min-h-[36px] px-2.5 rounded-[8px] text-[15px] font-semibold text-[#4DA3FF] hover:bg-white/10"
          >
            Undo
          </button>
        )}
        <button
          type="button"
          onClick={dismissToast}
          aria-label="Dismiss"
          className="w-8 h-8 flex items-center justify-center rounded-full text-white/70 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
