import React from 'react';

interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  label?: React.ReactNode;
  className?: string;
}

export const Checkbox: React.FC<CheckboxProps> = ({
  checked,
  onChange,
  disabled,
  label,
  className = '',
}) => (
  <label
    className={`inline-flex cursor-pointer items-center gap-2.5 select-none ${
      disabled ? 'cursor-not-allowed opacity-60' : ''
    } ${className}`}
  >
    <input
      type="checkbox"
      checked={checked}
      disabled={disabled}
      onChange={(e) => onChange(e.target.checked)}
      className="h-4 w-4 rounded-[4px] border border-[#d2d2cc] accent-[#111214] focus-visible:outline-2 focus-visible:outline-[#c23b22]"
    />
    {label}
  </label>
);

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}

export const Switch: React.FC<SwitchProps> = ({ checked, onChange, label, disabled }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={label}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`relative inline-flex h-[22px] w-9 shrink-0 items-center rounded-full border transition-colors duration-150 ${
      checked ? 'border-[#111214] bg-[#111214]' : 'border-[#d2d2cc] bg-[#e6e6e2]'
    } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`}
  >
    <span
      className={`inline-block h-4 w-4 rounded-full bg-white shadow-sm transition-transform duration-150 ${
        checked ? 'translate-x-[17px]' : 'translate-x-[2px]'
      }`}
    />
  </button>
);

export interface TabOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export function Tabs<T extends string>({
  options,
  value,
  onChange,
  className = '',
}: {
  options: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="tablist" className={`flex items-center border-b border-[#e6e6e2] ${className}`}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(opt.value)}
            className={`relative inline-flex items-center gap-1.5 px-3 py-2.5 text-[13px] font-medium transition-colors ${
              active ? 'text-[#111214]' : 'text-[#6e737d] hover:text-[#111214]'
            }`}
          >
            {opt.label}
            {opt.count !== undefined && (
              <span className="tabular-nums text-[12px] text-[#6e737d]">{opt.count}</span>
            )}
            {active && (
              <span className="absolute inset-x-0 bottom-0 h-[2px] rounded-full bg-[#c23b22]" />
            )}
          </button>
        );
      })}
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className = '',
}: {
  options: TabOption<T>[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`inline-flex shrink-0 items-center rounded-[8px] border border-[#e6e6e2] bg-[#f2f2ef] p-0.5 ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`inline-flex h-8 min-h-[38px] sm:min-h-0 items-center gap-1.5 rounded-[6px] px-3 text-[13px] font-medium whitespace-nowrap transition-all duration-150 ${
              active
                ? 'bg-white text-[#111214] shadow-[0_1px_3px_rgba(17,18,20,0.08)]'
                : 'text-[#4e525a] hover:text-[#111214]'
            }`}
          >
            {opt.label}
            {opt.count !== undefined && (
              <span className="tabular-nums text-[11px] text-[#6e737d]">{opt.count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
