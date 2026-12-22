import React from 'react';
import { Search, X } from 'lucide-react';

const CONTROL_BASE =
  'w-full rounded-[6px] border border-[#d2d2cc] bg-white text-[13px] text-[#111214] placeholder:text-[#7d828c] transition-[border-color,box-shadow] duration-150 focus:border-[#111214] focus:outline-none disabled:bg-[#f2f2ef] disabled:text-[#6e737d]';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className = '', ...rest }, ref) => (
  <input
    ref={ref}
    className={`h-9 min-h-[42px] px-3 sm:min-h-[36px] ${CONTROL_BASE} ${className}`}
    {...rest}
  />
));
Input.displayName = 'Input';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className = '', ...rest }, ref) => (
  <textarea
    ref={ref}
    className={`px-3 py-2 leading-relaxed ${CONTROL_BASE} ${className}`}
    {...rest}
  />
));
Textarea.displayName = 'Textarea';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className = '', children, ...rest }, ref) => {
  const hasWidth = /(?:^|\s)(?:!)?w-/.test(className);
  return (
    <select
      ref={ref}
      className={`h-9 min-h-[42px] cursor-pointer rounded-[6px] border border-[#d2d2cc] bg-white px-2.5 pr-7 text-[13px] text-[#111214] transition-[border-color,box-shadow] duration-150 focus:border-[#111214] focus:outline-none disabled:bg-[#f2f2ef] disabled:text-[#6e737d] sm:min-h-[36px] ${
        hasWidth ? '' : 'w-full'
      } ${className}`}
      {...rest}
    >
      {children}
    </select>
  );
});
Select.displayName = 'Select';

interface SearchInputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'onChange'> {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  containerClassName?: string;
}

export const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  ({ value, onChange, onClear, className = '', containerClassName = '', ...rest }, ref) => (
    <div className={`relative flex items-center ${containerClassName || className}`}>
      <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[#6e737d]" />
      <input
        ref={ref}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 min-h-[40px] w-full rounded-[6px] border border-[#e6e6e2] bg-[#f6f6f4] pl-9 pr-8 text-[13px] text-[#111214] placeholder:text-[#6e737d] transition-[background-color,border-color] duration-150 focus:border-[#cfcfc8] focus:bg-white focus:outline-none sm:min-h-[36px]"
        {...rest}
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            onClear?.();
          }}
          className="absolute right-2 rounded-[4px] p-1 text-[#6e737d] hover:bg-[#e6e6e2] hover:text-[#111214]"
          aria-label="Clear search"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  )
);
SearchInput.displayName = 'SearchInput';
