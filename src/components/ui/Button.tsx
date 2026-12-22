import React from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dark' | 'icon';
export type ButtonSize = 'sm' | 'md';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  active?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'border border-[#c23b22] bg-[#c23b22] text-white hover:bg-[#a32e19] hover:border-[#a32e19]',
  dark:
    'border border-[#111214] bg-[#111214] text-white hover:bg-[#2a2d33] hover:border-[#2a2d33]',
  secondary:
    'border border-[#d2d2cc] bg-white text-[#111214] hover:bg-[#f2f2ef] hover:border-[#b5b5ad]',
  ghost:
    'border border-transparent bg-transparent text-[#4e525a] hover:bg-[#f2f2ef] hover:text-[#111214]',
  danger:
    'border border-[#f0c6be] bg-[#fdf1ee] text-[#b42318] hover:bg-[#fae2dd]',
  icon:
    'border border-transparent bg-transparent text-[#4e525a] hover:bg-[#f2f2ef] hover:text-[#111214] px-0',
};

const SIZE_CLASSES: Record<ButtonSize, string> = {
  sm: 'h-8 px-2.5 text-[12.5px] min-h-[38px] sm:min-h-[32px]',
  md: 'h-9 px-3.5 text-[13px] min-h-[44px] sm:min-h-[36px]',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'secondary',
      size = 'sm',
      active = false,
      className = '',
      type = 'button',
      children,
      ...rest
    },
    ref
  ) => {
    const iconWidth = variant === 'icon' ? (size === 'sm' ? 'w-8' : 'w-9') : '';
    const activeStyle = active
      ? '!border-[#c23b22] !bg-[#fdf1ee] !text-[#a32e19]'
      : '';

    return (
      <button
        ref={ref}
        type={type}
        className={`inline-flex items-center justify-center gap-1.5 rounded-[6px] font-medium leading-none whitespace-nowrap transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${iconWidth} ${activeStyle} ${className}`}
        {...rest}
      >
        {children}
      </button>
    );
  }
);
Button.displayName = 'Button';
