import React from 'react';

export type BadgeTone =
  | 'neutral'
  | 'primary'
  | 'info'
  | 'warning'
  | 'danger'
  | 'success'
  | 'violet';

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-[#f6f6f4] border-[#e6e6e2] text-[#4e525a]',
  primary: 'bg-[#ecf5ee] border-[#c2dfc7] text-[#166534]',
  info: 'bg-[#edf4f7] border-[#c0d7e2] text-[#1e5c7a]',
  warning: 'bg-[#fdf4e7] border-[#ebd2aa] text-[#9a4a06]',
  danger: 'bg-[#fdf0ee] border-[#f0c7c2] text-[#b42318]',
  success: 'bg-[#ecf5ee] border-[#c2dfc7] text-[#166534]',
  violet: 'bg-[#f6f6f4] border-[#d6cfc1] text-[#4e525a]',
};

interface BadgeProps {
  tone?: BadgeTone;
  dotColor?: string;
  pill?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const Badge: React.FC<BadgeProps> = ({
  tone = 'neutral',
  dotColor,
  pill = false,
  className = '',
  children,
}) => (
  <span
    className={`inline-flex items-center gap-1.5 border px-2 py-[2px] text-[11.5px] font-medium leading-[1.3] whitespace-nowrap ${
      pill ? 'rounded-full' : 'rounded-[6px]'
    } ${TONE_CLASSES[tone]} ${className}`}
  >
    {dotColor && (
      <span
        className="inline-block h-1.5 w-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: dotColor }}
        aria-hidden="true"
      />
    )}
    {children}
  </span>
);
