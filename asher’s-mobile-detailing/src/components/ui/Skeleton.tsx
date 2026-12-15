import React from 'react';

interface SkeletonProps {
  className?: string;
}

export const Skeleton: React.FC<SkeletonProps> = ({ className = 'h-5 w-full' }) => (
  <div
    aria-hidden="true"
    className={`rounded-[10px] bg-[var(--bg-secondary)] animate-pulse ${className}`}
  />
);
