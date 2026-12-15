import React from 'react';

const AVATAR_TINTS = [
  { bg: 'rgba(0, 122, 255, 0.14)', fg: '#007AFF' },
  { bg: 'rgba(52, 199, 89, 0.15)', fg: '#248A3D' },
  { bg: 'rgba(48, 176, 199, 0.16)', fg: '#0C8196' },
  { bg: 'rgba(88, 86, 214, 0.15)', fg: '#5856D6' },
  { bg: 'rgba(255, 149, 0, 0.16)', fg: '#C97000' },
  { bg: 'rgba(255, 59, 48, 0.14)', fg: '#D70015' },
];

function hashName(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) {
    h = (h * 31 + name.charCodeAt(i)) >>> 0;
  }
  return h;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

interface AvatarProps {
  name: string;
  size?: number;
}

export const Avatar: React.FC<AvatarProps> = ({ name, size = 40 }) => {
  const tint = AVATAR_TINTS[hashName(name || 'A') % AVATAR_TINTS.length];
  const initials = getInitials(name);

  return (
    <div
      aria-hidden="true"
      className="rounded-full flex items-center justify-center font-semibold shrink-0 select-none"
      style={{
        width: size,
        height: size,
        backgroundColor: tint.bg,
        color: tint.fg,
        fontSize: Math.round(size * 0.37),
      }}
    >
      {initials}
    </div>
  );
};
