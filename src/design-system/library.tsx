import type { ReactNode } from "react";
import { Button } from "./primitives";

export function LibrarySkeleton({ count = 2 }: { count?: number }) {
  return (
    <div className="lib-skeletons" aria-busy="true" data-testid="library-skeleton">
      {Array.from({ length: count }, (_, index) => (
        <div className="card lib-card skeleton-card" aria-hidden="true" key={index}>
          <span className="skeleton-block skeleton-cover" />
          <span className="skeleton-lines">
            <span className="skeleton-block skeleton-line skeleton-line-title" />
            <span className="skeleton-block skeleton-line skeleton-line-sub" />
          </span>
        </div>
      ))}
    </div>
  );
}

export function LibraryEmptyState({ children, action, className = "" }: { children: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={["card", "lib-card", "lib-empty", className].filter(Boolean).join(" ")}>
      {children}
      {action}
    </div>
  );
}

export type LibraryFilterPillProps = {
  label: ReactNode;
  count?: ReactNode;
  selected?: boolean;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  testId?: string;
  "aria-label"?: string;
};

export function LibraryFilterPill({ label, count, selected = false, pressed, disabled = false, onClick, testId, "aria-label": ariaLabel }: LibraryFilterPillProps) {
  return (
    <Button
      variant="ghost"
      size="sm"
      role={pressed === undefined ? "radio" : undefined}
      aria-checked={pressed === undefined ? selected : undefined}
      aria-pressed={pressed}
      disabled={disabled}
      aria-label={ariaLabel}
      className={["lib-pill", selected ? "is-selected" : ""].filter(Boolean).join(" ")}
      onClick={onClick}
    >
      {label}{count !== undefined && <span className="lib-pill-count" data-testid={testId}>{count}</span>}
    </Button>
  );
}
