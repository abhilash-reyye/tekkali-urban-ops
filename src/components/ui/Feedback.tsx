import React from 'react';
import { AlertCircle, Loader2, X } from 'lucide-react';

export const EmptyState: React.FC<{
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ icon, title, description, action, className = '' }) => (
  <div className={`flex flex-col items-center justify-center px-5 py-10 text-center ${className}`}>
    {icon && <div className="mb-2.5 text-[#6e737d] opacity-70">{icon}</div>}
    <div className="text-[14px] font-semibold text-[#111214]">{title}</div>
    {description && <p className="mt-1 max-w-xs text-[13px] text-[#6e737d]">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

export const LoadingState: React.FC<{ label?: string; className?: string }> = ({
  label = 'Loading...',
  className = '',
}) => (
  <div className={`flex items-center justify-center gap-2 px-4 py-8 text-[13px] text-[#6e737d] ${className}`}>
    <Loader2 className="h-4 w-4 animate-spin" />
    <span>{label}</span>
  </div>
);

export const ErrorState: React.FC<{
  title?: string;
  message: string;
  action?: React.ReactNode;
  className?: string;
}> = ({ title = 'Something went wrong', message, action, className = '' }) => (
  <div
    className={`rounded-[10px] border border-[#f0c7c2] bg-[#fdf0ee] p-4 text-[13px] text-[#b42318] ${className}`}
    role="alert"
  >
    <div className="flex items-start gap-2.5">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <div className="font-semibold">{title}</div>
        <p className="mt-0.5 break-words opacity-90">{message}</p>
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  </div>
);

export const Toast: React.FC<{
  text: string;
  tone?: 'info' | 'success' | 'warn';
  onDismiss: () => void;
}> = ({ text, tone = 'info', onDismiss }) => {
  const toneCls =
    tone === 'success'
      ? 'border-[#111214] bg-[#111214] text-white'
      : tone === 'warn'
      ? 'border-[#ebd2aa] bg-[#fdf4e7] text-[#7c3d06]'
      : 'border-[#d2d2cc] bg-white text-[#111214]';

  return (
    <div
      className={`anim-pop pointer-events-auto flex max-w-sm items-center gap-3 rounded-[10px] border px-3.5 py-2.5 text-[13px] font-medium shadow-popover ${toneCls}`}
      role="status"
    >
      <span className="leading-snug">{text}</span>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 opacity-70 hover:opacity-100"
        aria-label="Dismiss message"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
