import React, { useEffect, useRef, useState } from 'react';
import { MoreHorizontal, X } from 'lucide-react';

interface PopoverProps {
  open: boolean;
  onClose: () => void;
  anchorRef?: React.RefObject<HTMLElement | null>;
  align?: 'left' | 'right';
  placement?: 'bottom' | 'top' | 'custom';
  widthClass?: string;
  title?: string;
  className?: string;
  children: React.ReactNode;
}

export const Popover: React.FC<PopoverProps> = ({
  open,
  onClose,
  anchorRef,
  align = 'left',
  placement = 'bottom',
  widthClass = 'w-72',
  title,
  className = '',
  children,
}) => {
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current?.contains(target)) return;
      if (anchorRef?.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [anchorRef, onClose, open]);

  if (!open) return null;

  return (
    <div
      ref={panelRef}
      role="dialog"
      className={`anim-pop absolute z-[950] max-w-[calc(100vw-20px)] rounded-[8px] border border-[#e6e6e2] bg-white shadow-popover ${
        placement === 'bottom'
          ? `top-full mt-2 ${align === 'right' ? 'right-0' : 'left-0'}`
          : placement === 'top'
          ? `bottom-full mb-2 ${align === 'right' ? 'right-0' : 'left-0'}`
          : ''
      } ${widthClass} ${className}`}
    >
      {title && (
        <div className="flex items-center justify-between border-b border-[#e6e6e2] px-3.5 py-2.5">
          <span className="text-[13px] font-semibold text-[#111214]">{title}</span>
          <button
            type="button"
            onClick={onClose}
            className="rounded-[5px] p-1 text-[#6e737d] hover:bg-[#f2f2ef] hover:text-[#111214]"
            aria-label={`Close ${title}`}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {children}
    </div>
  );
};

export interface OverflowMenuItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  onClick: () => void;
  danger?: boolean;
  dividerBefore?: boolean;
  disabled?: boolean;
}

export const OverflowMenu: React.FC<{
  items: OverflowMenuItem[];
  ariaLabel?: string;
  align?: 'left' | 'right';
}> = ({ items, ariaLabel = 'More actions', align = 'right' }) => {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);

  if (items.length === 0) return null;

  return (
    <div className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={ariaLabel}
        aria-expanded={open}
        className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-transparent text-[#4e525a] hover:bg-[#f2f2ef] hover:text-[#111214]"
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      <Popover
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={btnRef}
        align={align}
        widthClass="w-52"
      >
        <div className="p-1" role="menu">
          {items.map((item) => (
            <React.Fragment key={item.id}>
              {item.dividerBefore && <div className="my-1 border-t border-[#e6e6e2]" />}
              <button
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  setOpen(false);
                  item.onClick();
                }}
                className={`flex w-full items-center gap-2.5 rounded-[7px] px-2.5 py-2 text-left text-[13px] transition-colors disabled:opacity-50 ${
                  item.danger
                    ? 'text-[#b42318] hover:bg-[#fef2f2]'
                    : 'text-[#111214] hover:bg-[#f2f2ef]'
                }`}
              >
                {item.icon && <span className="shrink-0 opacity-75">{item.icon}</span>}
                <span className="truncate">{item.label}</span>
              </button>
            </React.Fragment>
          ))}
        </div>
      </Popover>
    </div>
  );
};

export const Modal: React.FC<{
  open: boolean;
  onClose: () => void;
  title?: string;
  maxWidthClass?: string;
  children: React.ReactNode;
}> = ({ open, onClose, title, maxWidthClass = 'max-w-lg', children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose, open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-[#111214]/45 p-3 sm:p-5 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`anim-pop relative w-full overflow-hidden rounded-[14px] border border-[#e6e6e2] bg-white shadow-modal ${maxWidthClass}`}
        onClick={(e) => e.stopPropagation()}
      >
        {title && (
          <div className="flex items-center justify-between border-b border-[#e6e6e2] px-5 py-3.5">
            <h2 className="text-[16px] font-semibold tracking-[-0.015em] text-[#111214]">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              className="rounded-[8px] p-1.5 text-[#6e737d] hover:bg-[#f2f2ef] hover:text-[#111214]"
              aria-label="Close dialog"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {children}
      </div>
    </div>
  );
};

export const Drawer: React.FC<{
  open: boolean;
  onClose: () => void;
  side?: 'left' | 'right';
  widthClass?: string;
  children: React.ReactNode;
}> = ({ open, onClose, side = 'right', widthClass = 'w-72', children }) => {
  if (!open) return null;
  return (
    <div className={`fixed inset-0 z-[1050] flex ${side === 'right' ? 'justify-end' : 'justify-start'}`}>
      <div
        className="fixed inset-0 bg-[#111214]/35"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        className={`relative z-10 h-full max-w-[85vw] border-[#e6e6e2] bg-white shadow-modal ${
          side === 'right' ? 'anim-panel-right border-l' : 'anim-panel-left border-r'
        } ${widthClass}`}
      >
        {children}
      </aside>
    </div>
  );
};

export const Tooltip: React.FC<{ label: string; children: React.ReactElement }> = ({
  label,
  children,
}) => React.cloneElement(children, { title: label } as Record<string, unknown>);
