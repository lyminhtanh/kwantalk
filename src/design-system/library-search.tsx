import type { ChangeEvent, InputHTMLAttributes, ReactNode } from "react";
import { IconButton } from "./primitives";

export function LibrarySearchField({ value, onChange, placeholder, label, clearLabel, leading, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> & { value: string; onChange: (value: string) => void; placeholder: string; label: string; clearLabel: string; leading?: ReactNode }) {
  const handleChange = (event: ChangeEvent<HTMLInputElement>) => onChange(event.target.value);
  return (
    <div className={["lib-search-wrap", value ? "has-text" : ""].join(" ")}>
      <span className="lib-search-icon" aria-hidden="true">{leading ?? <span>⌕</span>}</span>
      <input {...props} className={["lib-search", value ? "has-text" : "", props.className].filter(Boolean).join(" ")} aria-label={label} value={value} onChange={handleChange} placeholder={placeholder} />
      {value && <IconButton icon="close" size="sm" label={clearLabel} className="lib-search-clear" data-testid="library-search-clear" onClick={() => onChange("")} />}
    </div>
  );
}
