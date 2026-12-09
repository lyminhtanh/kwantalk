"use client";

import { KeyboardEvent, ReactNode, useRef } from "react";

export type SegmentedOption<T extends string> = {
  value: T;
  label: ReactNode;
  disabled?: boolean;
  ariaLabel?: string;
};

/**
 * APG radiogroup with roving tabindex: only the checked option (or the first
 * enabled one) is tabbable; Arrow keys move focus AND selection, Home/End jump
 * to the ends. Renders the same `chip` buttons as before, so no visual change.
 */
export function SegmentedRadio<T extends string>(props: {
  label: string;
  value: T;
  onChange: (value: T) => void;
  options: SegmentedOption<T>[];
  className?: string;
  leading?: ReactNode;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const { label, value, onChange, options, className, leading } = props;
  const enabled = options.map((o, i) => (o.disabled ? -1 : i)).filter((i) => i >= 0);
  const checkedIndex = options.findIndex((o) => o.value === value && !o.disabled);
  const tabbable = checkedIndex >= 0 ? checkedIndex : enabled[0];

  const select = (index: number) => {
    const option = options[index];
    if (!option || option.disabled) return;
    onChange(option.value);
    refs.current[index]?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const pos = enabled.indexOf(index);
    let next: number | undefined;
    switch (event.key) {
      case "ArrowRight": case "ArrowDown": next = enabled[(pos + 1) % enabled.length]; break;
      case "ArrowLeft": case "ArrowUp": next = enabled[(pos - 1 + enabled.length) % enabled.length]; break;
      case "Home": next = enabled[0]; break;
      case "End": next = enabled[enabled.length - 1]; break;
      default: return;
    }
    if (next === undefined) return;
    event.preventDefault();
    select(next);
  };

  return (
    <div className={className ?? "chips"} role="radiogroup" aria-label={label}>
      {leading}
      {options.map((option, index) => (
        <button
          key={option.value}
          ref={(el) => { refs.current[index] = el; }}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          aria-label={option.ariaLabel}
          disabled={option.disabled}
          tabIndex={index === tabbable ? 0 : -1}
          className="chip"
          onClick={() => onChange(option.value)}
          onKeyDown={(event) => onKeyDown(event, index)}
        >{option.label}</button>
      ))}
    </div>
  );
}
