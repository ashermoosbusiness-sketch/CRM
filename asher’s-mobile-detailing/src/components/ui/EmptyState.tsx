import React from 'react';
import { Button } from './Button';

interface EmptyStateProps {
  illustration?: React.ReactNode;
  sentence: string;
  buttonLabel?: string;
  onAction?: () => void;
}

export const CarAndBucketIllustration: React.FC = () => (
  <svg
    width="120"
    height="84"
    viewBox="0 0 120 84"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
    aria-hidden="true"
  >
    {/* Soft driveway ground */}
    <ellipse cx="60" cy="72" rx="48" ry="6" fill="#E5E5EA" fillOpacity="0.6" />
    {/* Flat hatchback / car silhouette */}
    <path
      d="M16 54C16 49.5817 19.5817 46 24 46H82C86.4183 46 90 49.5817 90 54V60C90 62.2091 88.2091 64 86 64H20C17.7909 64 16 62.2091 16 60V54Z"
      fill="#007AFF"
      fillOpacity="0.16"
    />
    <path
      d="M27 46L34.5 32.5C35.8 30.2 38.2 28.8 40.9 28.8H65.5C68.6 28.8 71.4 30.6 72.7 33.4L79 46H27Z"
      fill="#30B0C7"
      fillOpacity="0.22"
    />
    <circle cx="32" cy="64" r="7" fill="#1D1D1F" fillOpacity="0.75" />
    <circle cx="32" cy="64" r="3" fill="#FFFFFF" />
    <circle cx="74" cy="64" r="7" fill="#1D1D1F" fillOpacity="0.75" />
    <circle cx="74" cy="64" r="3" fill="#FFFFFF" />
    {/* Wash bucket */}
    <path d="M93 48H109L106.5 66H95.5L93 48Z" fill="#30B0C7" fillOpacity="0.35" />
    <rect x="91.5" y="46" width="19" height="3" rx="1.5" fill="#007AFF" fillOpacity="0.45" />
    <path
      d="M95 46C95 41 107 41 107 46"
      stroke="#5856D6"
      strokeOpacity="0.45"
      strokeWidth="2"
      strokeLinecap="round"
    />
    {/* Water droplet */}
    <path
      d="M101 25C101 25 96 31.5 96 35C96 37.7614 98.2386 40 101 40C103.761 40 106 37.7614 106 35C106 31.5 101 25 101 25Z"
      fill="#30B0C7"
      fillOpacity="0.55"
    />
  </svg>
);

export const EmptyState: React.FC<EmptyStateProps> = ({
  illustration,
  sentence,
  buttonLabel,
  onAction,
}) => {
  return (
    <div className="py-12 px-6 flex flex-col items-center text-center max-w-[320px] mx-auto">
      <div className="mb-4">{illustration ?? <CarAndBucketIllustration />}</div>
      <p className="type-body text-[var(--text-secondary)] mb-5">{sentence}</p>
      {buttonLabel && onAction && (
        <Button variant="primary" onClick={onAction}>
          {buttonLabel}
        </Button>
      )}
    </div>
  );
};
