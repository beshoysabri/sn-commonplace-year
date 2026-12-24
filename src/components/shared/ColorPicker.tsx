import { useState } from 'react';
import { PALETTE } from '../../lib/colors';
import { CheckIcon } from '../../lib/icons';

interface ColorPickerProps {
  value: string;
  onChange: (hex: string) => void;
  /** Allow the user to type a custom hex below the palette. */
  allowCustom?: boolean;
  disabled?: boolean;
}

const HEX = /^#[0-9a-f]{6}$/i;

export function ColorPicker({
  value,
  onChange,
  allowCustom = true,
  disabled = false,
}: ColorPickerProps) {
  const active = value.toLowerCase();
  /** Half a colour is none: what is being typed counts from its last digit. */
  const [typing, setTyping] = useState<string | null>(null);
  return (
    <div className="cp-color-picker">
      <div className="cp-color-swatches">
        {PALETTE.map((c) => {
          const isActive = c.hex.toLowerCase() === active;
          return (
            <button
              key={c.hex}
              type="button"
              className={`cp-color-swatch ${isActive ? 'active' : ''}`}
              style={{ background: c.hex }}
              disabled={disabled}
              onClick={() => onChange(c.hex)}
              title={c.name}
              aria-label={c.name}
              aria-pressed={isActive}
            >
              {isActive && <CheckIcon size={12} />}
            </button>
          );
        })}
      </div>
      {allowCustom && (
        <label className="cp-color-custom">
          <span>Custom</span>
          <input
            type="color"
            value={HEX.test(value) ? value : '#808080'}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value)}
            aria-label="Custom color"
          />
          <input
            type="text"
            className="cp-color-custom-text"
            value={typing ?? value}
            readOnly={disabled}
            onChange={(e) => {
              setTyping(e.target.value);
              if (HEX.test(e.target.value)) onChange(e.target.value);
            }}
            onBlur={() => setTyping(null)}
            maxLength={7}
            aria-label="Custom hex"
          />
        </label>
      )}
    </div>
  );
}
