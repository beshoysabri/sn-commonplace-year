import { forwardRef } from 'react';
import { CloseIcon, SearchIcon } from '../../lib/icons';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  onClear?: () => void;
  autoFocus?: boolean;
  disabled?: boolean;
}

export const SearchBar = forwardRef<HTMLInputElement, SearchBarProps>(
  function SearchBar(
    { value, onChange, placeholder = 'Search…', onClear, autoFocus, disabled },
    ref,
  ) {
    return (
      <div className={`cp-search-bar ${disabled ? 'off' : ''}`}>
        <SearchIcon size={14} aria-hidden="true" />
        <input
          ref={ref}
          type="search"
          className="cp-search-input"
          value={value}
          dir="auto"
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoFocus={autoFocus}
          disabled={disabled}
          aria-label={placeholder}
        />
        {value && !disabled && (
          <button
            type="button"
            className="cp-search-clear"
            onClick={() => (onClear ? onClear() : onChange(''))}
            aria-label="Clear search"
          >
            <CloseIcon size={12} />
          </button>
        )}
      </div>
    );
  },
);
