import { BRAND_BLUSH, BRAND_HORN, BRAND_MINT } from "@/lib/brand";

/** The little unicorn (ADR 0025): brand mark for the about page, app icons, empty states, the guide chat launcher and its thinking state — never inside practice content. */
export function BrandMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <polygon points="16,2 19.5,9 12.5,9" fill={BRAND_HORN} />
      <circle cx="16" cy="18" r="11" fill={BRAND_MINT} />
      <circle cx="12.5" cy="17" r="1.5" fill="#0B0B0B" />
      <circle cx="19.5" cy="17" r="1.5" fill="#0B0B0B" />
      <circle cx="10" cy="19.5" r="2" fill={BRAND_BLUSH} opacity="0.85" />
      <circle cx="22" cy="19.5" r="2" fill={BRAND_BLUSH} opacity="0.85" />
      <path d="M13.5 21 Q16 23.5 18.5 21" stroke="#0B0B0B" strokeWidth="1.6" fill="none" strokeLinecap="round" />
    </svg>
  );
}
