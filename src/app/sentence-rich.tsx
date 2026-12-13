import { buildHighlightSpans, type SentencePair } from "@/lib/lessons";

/** Rich sentence fields (ADR 0163 B4): highlight spans, speaking notes, visual ref/image. */
export function hasHighlight(pair: SentencePair): boolean {
  return buildHighlightSpans(pair.english, {
    tokens: pair.tokens?.filter((t) => t.highlight !== false),
    highlightWords: pair.highlightWords,
  }).length > 0;
}

export function HighlightedText({ pair }: { pair: SentencePair }) {
  const spans = buildHighlightSpans(pair.english, {
    tokens: pair.tokens?.filter((t) => t.highlight !== false),
    highlightWords: pair.highlightWords,
  });
  if (!spans.length) return <>{pair.english}</>;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  spans.forEach((span, i) => {
    if (span.startChar > cursor) parts.push(pair.english.slice(cursor, span.startChar));
    parts.push(
      <mark className="sentence-highlight" data-testid="sentence-highlight" key={`${span.startChar}-${i}`}>
        {span.text}
      </mark>,
    );
    cursor = span.endChar;
  });
  if (cursor < pair.english.length) parts.push(pair.english.slice(cursor));
  return <>{parts}</>;
}

export function SpeakingNotes({ pair }: { pair: SentencePair }) {
  const notes = pair.speakingNotes;
  if (!notes || (!notes.focus?.trim() && !notes.ipaHint?.trim() && !notes.stressCues?.length)) return null;
  return (
    <div className="speaking-notes" data-testid="speaking-notes">
      {notes.focus?.trim() && <p data-testid="speaking-notes-focus">{notes.focus}</p>}
      {notes.ipaHint?.trim() && <p className="speaking-notes-ipa" data-testid="speaking-notes-ipa">{notes.ipaHint}</p>}
      {notes.stressCues?.length ? <p data-testid="speaking-notes-stress">{notes.stressCues.join(" · ")}</p> : null}
    </div>
  );
}

export function SentenceVisual({ pair }: { pair: SentencePair }) {
  const validImage = pair.imageUrl && /^https:\/\//i.test(pair.imageUrl);
  if (!validImage && !pair.visualRef?.trim()) return null;
  return (
    <div className="sentence-visual" data-testid="sentence-visual">
      {validImage && (
        // eslint-disable-next-line @next/next/no-img-element -- external lesson image from any https host
        <img className="sentence-visual-img" src={pair.imageUrl} alt="" loading="lazy" />
      )}
      {!!pair.visualRef?.trim() && (
        <span className="sentence-visual-chip" data-testid="sentence-visual-ref">{pair.visualRef}</span>
      )}
    </div>
  );
}
