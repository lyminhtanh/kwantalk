export function SkeletonCard({ tall = false }: { tall?: boolean }) {
  return (
    <div className={`card skeleton-card${tall ? " skeleton-card-tall" : ""}`} aria-hidden="true">
      <span className="skeleton-block skeleton-cover" />
      <span className="skeleton-lines">
        <span className="skeleton-block skeleton-line skeleton-line-title" />
        <span className="skeleton-block skeleton-line skeleton-line-sub" />
      </span>
    </div>
  );
}

export function SkeletonPage({ cards = 3, tall = false }: { cards?: number; tall?: boolean }) {
  return (
    <div data-testid="route-skeleton" aria-busy="true" className="skeleton-page">
      <span className="skeleton-block skeleton-heading" aria-hidden="true" />
      <span className="skeleton-block skeleton-subheading" aria-hidden="true" />
      {Array.from({ length: cards }, (_, i) => (
        <SkeletonCard key={i} tall={tall} />
      ))}
    </div>
  );
}
