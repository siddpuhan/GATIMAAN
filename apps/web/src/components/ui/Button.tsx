import React from 'react';

export type ButtonVariant =
  | 'primary'
  | 'secondary'
  | 'outline'
  | 'success'
  | 'warning'
  | 'destructive'
  | 'destructive-outline'
  | 'ghost';

export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  isLoading?: boolean;
  loadingText?: string;
  icon?: React.ReactNode;
  iconPosition?: 'left' | 'right';
  fullWidth?: boolean;
}

const variantStyles: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--ink)] hover:opacity-90 text-[var(--page)] border border-[var(--ink)] shadow-[var(--shadow-small)]',
  secondary:
    'bg-[var(--surface-muted)] hover:bg-[var(--surface)] text-[var(--ink)] border border-[var(--line)]',
  outline:
    'bg-[var(--surface-raised)] hover:bg-[var(--surface-muted)] text-[var(--ink)] border border-[var(--line-strong)]',
  success:
    'bg-[var(--positive)] hover:opacity-90 text-white border border-[var(--positive)] shadow-[var(--shadow-small)]',
  warning:
    'bg-[var(--warning)] hover:opacity-90 active:opacity-80 text-white border border-[var(--warning)] shadow-[var(--shadow-small)] focus-visible:ring-[var(--warning)]',
  destructive:
    'bg-[var(--danger)] hover:opacity-90 active:opacity-80 text-white border border-[var(--danger)] shadow-[var(--shadow-small)] focus-visible:ring-[var(--danger)]',
  'destructive-outline':
    'bg-[var(--surface-raised)] hover:bg-[var(--surface-muted)] text-[var(--danger)] border border-[var(--danger)]',
  ghost:
    'bg-transparent hover:bg-[var(--surface-muted)] text-[var(--ink-soft)] hover:text-[var(--ink)] border border-transparent',
};

const sizeStyles: Record<ButtonSize, string> = {
  sm: 'px-3 py-1.5 text-xs font-semibold rounded-lg min-h-[36px]',
  md: 'px-4 py-2.5 text-xs font-bold rounded-xl min-h-[44px]',
  lg: 'px-6 py-3 text-sm font-extrabold rounded-xl min-h-[50px]',
};

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    {
      variant = 'primary',
      size = 'md',
      isLoading = false,
      loadingText,
      icon,
      iconPosition = 'left',
      fullWidth = false,
      disabled,
      className = '',
      children,
      ...props
    },
    ref
  ) => {
    const isDisabled = disabled || isLoading;

    return (
      <button
        ref={ref}
        disabled={isDisabled}
        className={`inline-flex items-center justify-center gap-2 whitespace-nowrap transition-all duration-200 select-none cursor-pointer hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed disabled:pointer-events-none ${
          variantStyles[variant]
        } ${sizeStyles[size]} ${fullWidth ? 'w-full' : ''} ${className}`}
        {...props}
      >
        {isLoading ? (
          <>
            <span
              className="w-4 h-4 rounded-full border-2 border-current border-t-transparent animate-spin shrink-0"
              aria-hidden="true"
            />
            <span>{loadingText || children}</span>
          </>
        ) : (
          <>
            {icon && iconPosition === 'left' && <span className="shrink-0">{icon}</span>}
            <span>{children}</span>
            {icon && iconPosition === 'right' && <span className="shrink-0">{icon}</span>}
          </>
        )}
      </button>
    );
  }
);

Button.displayName = 'Button';
