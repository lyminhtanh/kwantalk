import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from "react";
import { Icon, type IconName } from "@/app/icon-set";

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  children: ReactNode;
};

export function Button({ variant = "secondary", size = "md", loading = false, disabled, children, className, ...props }: ButtonProps) {
  return (
    <button
      type="button"
      className={["ds-button", `ds-button-${variant}`, `ds-button-${size}`, className].filter(Boolean).join(" ")}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...props}
    >
      {loading ? "Loading…" : children}
    </button>
  );
}

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "children"> & {
  icon: IconName;
  label: string;
  size?: ButtonSize;
};

export function IconButton({ icon, label, size = "md", className, ...props }: IconButtonProps) {
  return (
    <button
      type="button"
      className={["ds-icon-button", `ds-icon-button-${size}`, className].filter(Boolean).join(" ")}
      aria-label={label}
      {...props}
    >
      <Icon name={icon} size={size === "sm" ? 16 : size === "lg" ? 24 : 20} />
    </button>
  );
}

export function Card({ children, className, ...props }: HTMLAttributes<HTMLElement> & { children: ReactNode }) {
  return <section className={["ds-card", className].filter(Boolean).join(" ")} {...props}>{children}</section>;
}

export function Badge({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "success" | "danger" | "accent"; className?: string }) {
  return <span className={["ds-badge", `ds-badge-${tone}`, className].filter(Boolean).join(" ")}>{children}</span>;
}

export type SegmentedOption<T extends string> = { value: T; label: ReactNode; disabled?: boolean };

export function SegmentedControl<T extends string>({ label, value, options, onChange, className }: { label: string; value: T; options: SegmentedOption<T>[]; onChange: (value: T) => void; className?: string }) {
  return (
    <div className={["ds-segmented", className].filter(Boolean).join(" ")} role="radiogroup" aria-label={label}>
      {options.map(option => (
        <button
          type="button"
          key={option.value}
          role="radio"
          aria-checked={value === option.value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
