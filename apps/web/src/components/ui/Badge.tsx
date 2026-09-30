import React from 'react';

export type BadgeVariant = 'navy' | 'success' | 'warning' | 'destructive' | 'neutral';
export type BadgeSize = 'sm' | 'md' | 'lg';

interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: BadgeVariant;
  size?: BadgeSize;
  dot?: boolean;
  pulse?: boolean;
  icon?: React.ReactNode;
  children: React.ReactNode;
}

const variantClasses: Record<BadgeVariant, string> = {
  navy: 'bg-[var(--ink)] text-[var(--page)] border-[var(--ink)] font-semibold',
  success: 'bg-[var(--positive-soft)] text-[var(--positive)] border-[var(--line)] font-semibold',
  warning: 'bg-[var(--surface-muted)] text-[var(--warning)] border-[var(--line)] font-semibold',
  destructive: 'bg-[var(--surface-muted)] text-[var(--danger)] border-[var(--line)] font-semibold',
  neutral: 'bg-[var(--surface-muted)] text-[var(--ink-soft)] border-[var(--line)] font-medium',
};

const dotClasses: Record<BadgeVariant, string> = {
  navy: 'bg-[var(--page)]',
  success: 'bg-[var(--positive)]',
  warning: 'bg-[var(--warning)]',
  destructive: 'bg-[var(--danger)]',
  neutral: 'bg-[var(--ink-soft)]',
};

const sizeClasses: Record<BadgeSize, string> = {
  sm: 'px-2 py-0.5 text-[11px]',
  md: 'px-2.5 py-1 text-xs',
  lg: 'px-3 py-1.5 text-sm',
};

export function Badge({
  variant = 'neutral',
  size = 'md',
  dot = false,
  pulse = false,
  icon,
  children,
  className = '',
  ...props
}: BadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    >
      {dot && (
        <span
          className={`w-1.5 h-1.5 rounded-full ${dotClasses[variant]} ${
            pulse ? 'animate-pulse' : ''
          }`}
          aria-hidden="true"
        />
      )}
      {icon && <span className="shrink-0">{icon}</span>}
      <span>{children}</span>
    </span>
  );
}
