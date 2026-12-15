import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  height?: 'medium' | 'large';
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export const BottomSheet: React.FC<BottomSheetProps> = ({
  open,
  onClose,
  title,
  height = 'medium',
  children,
  footer,
}) => {
  const [dragY, setDragY] = useState(0);
  const startYRef = useRef<number | null>(null);
  const draggingRef = useRef(false);

  useEffect(() => {
    if (!open) {
      setDragY(0);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, onClose]);

  if (!open) return null;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    startYRef.current = e.clientY;
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || startYRef.current === null) return;
    const delta = Math.max(0, e.clientY - startYRef.current);
    setDragY(delta);
  };

  const handlePointerUp = () => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    if (dragY > 90) {
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
    startYRef.current = null;
  };

  const heightClass = height === 'large' ? 'max-h-[92dvh] min-h-[68dvh]' : 'max-h-[75dvh]';

  return (
    <div
      className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/35 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={title ?? 'Sheet'}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          transform: `translate3d(0, ${dragY}px, 0)`,
          transition: draggingRef.current ? 'none' : 'transform 300ms var(--ease-ios)',
          boxShadow: 'var(--shadow-float)',
        }}
        className={`w-full md:max-w-[540px] bg-[var(--bg-surface)] rounded-t-[20px] md:rounded-[20px] flex flex-col overflow-hidden ${heightClass}`}
      >
        {/* Grabber & Header */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className="touch-none select-none pt-2.5 pb-3 px-4 flex flex-col items-center hairline-b shrink-0 cursor-grab active:cursor-grabbing"
        >
          <div className="w-9 h-[5px] rounded-full bg-[var(--text-tertiary)]/40 mb-2.5" />
          <div className="w-full flex items-center justify-between gap-3">
            <div className="w-11" />
            <h3 className="type-headline text-[var(--text-primary)] truncate text-center flex-1">
              {title ?? ''}
            </h3>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="min-w-[44px] min-h-[44px] -my-2 flex items-center justify-end text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <span className="w-7 h-7 rounded-full bg-[var(--bg-secondary)] flex items-center justify-center">
                <X className="w-4 h-4" strokeWidth={2} />
              </span>
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 py-4">{children}</div>

        {/* Optional Footer */}
        {footer && (
          <div className="px-4 pt-3 pb-4 pb-safe hairline-t bg-[var(--bg-surface)] shrink-0">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
};
