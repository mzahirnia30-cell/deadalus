import React, { useState, useEffect, useCallback } from 'react';
import { clsx } from 'clsx';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  helpText?: string;
  error?: string;
  icon?: React.ReactNode;
}

export function Input({
  label,
  helpText,
  error,
  icon,
  className,
  id,
  ...props
}: InputProps) {
  const inputId = id || `input-${label?.toLowerCase().replace(/\s+/g, '-')}`;

  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={inputId}
          className="block text-sm font-medium text-surface-700 mb-1"
        >
          {label}
        </label>
      )}
      <div className="relative">
        {icon && (
          <div className="absolute left-3 top-1/2 -translate-y-1/2 text-surface-400">
            {icon}
          </div>
        )}
        <input
          id={inputId}
          className={clsx(
            'w-full px-3 py-2 bg-surface-50 border rounded-lg text-surface-900 placeholder-surface-400',
            'focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-primary-500',
            'transition-[border-color,box-shadow,background-color] duration-150',
            error
              ? 'border-error focus:ring-error focus:border-error'
              : 'border-surface-300',
            icon && 'pl-10',
            className
          )}
          {...props}
        />
      </div>
      {helpText && !error && (
        <p className="mt-1 text-xs text-surface-500">{helpText}</p>
      )}
            {error && (
        <p className="mt-1 text-xs text-error">{error}</p>
      )}
    </div>
  );
}

// --- SearchInput (debounced query → onSearch) ---

const DEBOUNCE_MS = 325;

interface SearchInputProps {
  placeholder?: string;
  onSearch: (query: string) => void;
  icon?: React.ReactNode;
  loading?: boolean;
  className?: string;
}

export function SearchInput({
  placeholder = "Search...",
  onSearch,
  icon,
  loading,
  className,
}: SearchInputProps) {
  const [value, setValue] = useState("");
  const [debounced, setDebounced] = useState("");

  useEffect(() => {
    const id = setTimeout(() => setDebounced(value), DEBOUNCE_MS);
    return () => clearTimeout(id);
  }, [value]);

  useEffect(() => {
    if (debounced.trim().length >= 2 && debounced.trim().length <= 64) {
      onSearch(debounced.trim());
    }
  }, [debounced, onSearch]);

  const handleChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => setValue(e.target.value),
    []
  );

  const handleClear = useCallback(() => {
    setValue("");
    setDebounced("");
    onSearch("");
  }, [onSearch]);

  const showClear = value.length > 0;

  return (
    <div className={clsx("relative flex items-center gap-2", className)}>
      <Input
        placeholder={placeholder}
        value={value}
        onChange={handleChange}
        icon={
          icon || (
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
              />
            </svg>
          )
        }
        className="pr-8"
        autoComplete="off"
      />
      {loading && (
        <span className="absolute right-10 flex items-center">
          <span className="loading-spinner w-4 h-4" />
        </span>
      )}
      {showClear && !loading && (
        <button
          type="button"
          onClick={handleClear}
          className="absolute right-2 text-surface-400 hover:text-surface-600"
          aria-label="Clear search"
        >
          ✕
        </button>
      )}
    </div>
  );
}
