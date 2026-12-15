import React, { useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { triggerHaptic } from '../../utils/haptics';

interface PullToRefreshProps {
  onRefresh: () => Promise<void> | void;
  children: React.ReactNode;
}

export const PullToRefresh: React.FC<PullToRefreshProps> = ({ onRefresh, children }) => {
  const [pullDist, setPullDist] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const startYRef = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (window.scrollY <= 2 && !refreshing) {
      startYRef.current = e.touches[0].clientY;
    } else {
      startYRef.current = null;
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startYRef.current === null || refreshing) return;
    const delta = e.touches[0].clientY - startYRef.current;
    if (delta > 0 && window.scrollY <= 2) {
      setPullDist(Math.min(72, delta * 0.45));
    }
  };

  const handleTouchEnd = async () => {
    if (startYRef.current === null) return;
    startYRef.current = null;
    if (pullDist >= 48) {
      setRefreshing(true);
      triggerHaptic('light');
      try {
        await Promise.resolve(onRefresh());
      } finally {
        window.setTimeout(() => {
          setRefreshing(false);
          setPullDist(0);
        }, 320);
      }
    } else {
      setPullDist(0);
    }
  };

  return (
    <div
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {(pullDist > 6 || refreshing) && (
        <div
          className="flex items-center justify-center overflow-hidden transition-all duration-200"
          style={{ height: refreshing ? 40 : pullDist }}
        >
          <RefreshCw
            className={`w-4 h-4 text-[var(--text-secondary)] ${refreshing ? 'animate-spin' : ''}`}
            style={{ transform: `rotate(${pullDist * 4}deg)` }}
          />
        </div>
      )}
      {children}
    </div>
  );
};
