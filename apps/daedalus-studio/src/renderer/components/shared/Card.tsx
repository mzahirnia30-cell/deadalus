import React from 'react';
import { clsx } from 'clsx';

interface CardProps {
  children: React.ReactNode;
  className?: string;
  hover?: boolean;
  onClick?: () => void;
}

interface CardHeaderProps {
  children: React.ReactNode;
  className?: string;
  actions?: React.ReactNode;
}

interface CardTitleProps {
  children: React.ReactNode;
  className?: string;
}

interface CardContentProps {
  children: React.ReactNode;
  className?: string;
}

interface CardFooterProps {
  children: React.ReactNode;
  className?: string;
}

export function Card({ children, className, hover = false, onClick }: CardProps) {
  return (
    <div
      className={clsx(
        'bg-surface-50 border border-surface-200 rounded-xl p-4 shadow-sm',
        hover && 'hover:shadow-md hover:border-surface-300 transition-[box-shadow,border-color] duration-150 cursor-pointer',
        onClick && 'cursor-pointer',
        className
      )}
      onClick={onClick}
    >
      {children}
    </div>
  );
}

export function CardHeader({ children, className, actions }: CardHeaderProps) {
  return (
    // min-w-0 on the content side + shrink-0 on the actions side keep long
    // titles truncating instead of pushing buttons (Run, Test Connection...)
    // outside the card when the window narrows.
    <div className={clsx('flex items-center justify-between gap-2 mb-4', className)}>
      <div className="min-w-0 flex-1">{children}</div>
      {actions && <div className="shrink-0">{actions}</div>}
    </div>
  );
}

export function CardTitle({ children, className }: CardTitleProps) {
  return (
    <h3 className={clsx('text-lg font-semibold text-surface-900', className)}>
      {children}
    </h3>
  );
}

export function CardContent({ children, className }: CardContentProps) {
  return (
    <div className={clsx('text-surface-600', className)}>
      {children}
    </div>
  );
}

export function CardFooter({ children, className }: CardFooterProps) {
  return (
    <div className={clsx('mt-4 pt-4 border-t border-surface-200', className)}>
      {children}
    </div>
  );
}
