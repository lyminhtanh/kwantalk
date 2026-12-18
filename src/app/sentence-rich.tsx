import { buildHighlightSpans, type SentencePair } from "@/lib/lessons";

/** Rich sentence fields (ADR 0163 B4): highlight spans, speaking notes, visual ref/image. */
export function hasHighlight(pair: SentencePair, target = false): boolean {
  const text = target ? pair.vietnamese : pair.english;
  return buildHighlightSpans(text, {
    tokens: target ? undefined : pair.tokens?.filter((t) => t.highlight !== false),
    highlightWords: target ? pair.targetHighlightWords : pair.highlightWords,
  }).length > 0;
}

export function HighlightedText({ pair, target = false }: { pair: SentencePair; target?: boolean }) {
  const text = target ? pair.vietnamese : pair.english;
  const spans = buildHighlightSpans(text, {
    tokens: target ? undefined : pair.tokens?.filter((t) => t.highlight !== false),
    highlightWords: target ? pair.targetHighlightWords : pair.highlightWords,
  });
  if (!spans.length) return <>{text}</>;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  spans.forEach((span, i) => {
    if (span.startChar > cursor) parts.push(text.slice(cursor, span.startChar));
    parts.push(
      <mark className="sentence-highlight" data-testid="sentence-highlight" key={`${span.startChar}-${i}`}>
        {span.text}
      </mark>,
    );
    cursor = span.endChar;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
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

/** ADR 0177: the free-text sentence note (ADR 0146) — rendered under the speaking notes. */
export function PairNote({ pair }: { pair: SentencePair }) {
  if (!pair.note?.trim()) return null;
  return <p className="pair-note speaking-notes" data-testid="pair-note">{pair.note}</p>;
}

/** ADR 0177: per-word token notes — one small line per token that carries a real note. */
export function TokenNotes({ pair }: { pair: SentencePair }) {
  const noted = (pair.tokens ?? []).filter((t) => t.note?.trim());
  if (!noted.length) return null;
  return (
    <div className="speaking-notes token-notes" data-testid="token-notes">
      {noted.map((t, i) => <p key={`${t.startChar}-${i}`} data-testid="token-note"><strong>{t.text}</strong> — {t.note}</p>)}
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
