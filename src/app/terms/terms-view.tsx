"use client";

import { t, tx } from "@/lib/i18n";
import { useLessons } from "../providers";

type Block =
  | { kind: "title"; text: string }
  | { kind: "heading"; text: string; id?: string }
  | { kind: "paragraph"; text: string }
  | { kind: "list"; items: string[] };

/** Minimal renderer for the plain structure used in docs/legal/terms.*.md: one title, ## headings, paragraphs and "- " lists. */
function parse(source: string): Block[] {
  const blocks: Block[] = [];
  let items: string[] = [];
  const flush = () => {
    if (items.length) blocks.push({ kind: "list", items });
    items = [];
  };
  for (const raw of source.split("\n")) {
    const line = raw.trim();
    if (!line) {
      flush();
    } else if (line.startsWith("# ")) {
      flush();
      blocks.push({ kind: "title", text: line.slice(2) });
    } else if (line.startsWith("## ")) {
      flush();
      const text = line.slice(3);
      blocks.push({ kind: "heading", text, id: /privacy|quyền riêng tư/i.test(text) ? "privacy" : undefined });
    } else if (line.startsWith("- ")) {
      items.push(line.slice(2));
    } else if (/^(Cập nhật lần cuối|Last updated):/.test(line)) {
      flush();
    } else {
      flush();
      blocks.push({ kind: "paragraph", text: line });
    }
  }
  flush();
  return blocks;
}

export function TermsView({ vi, en, date }: { vi: string; en: string; date: string }) {
  const { uiLang } = useLessons();
  const blocks = parse(uiLang === "en" ? en : vi);
  const title = blocks.find((block) => block.kind === "title");
  return (
    <article className="legal">
      <h1 className="page-title">{title?.kind === "title" ? title.text : t(uiLang, "terms.title")}</h1>
      <p className="hint" data-testid="terms-updated">{tx(uiLang, "terms.updated", { date })}</p>
      <div className="legal-body">
        {blocks.map((block, index) => {
          if (block.kind === "title") return null;
          if (block.kind === "heading") return <h2 key={index} id={block.id}>{block.text}</h2>;
          if (block.kind === "list") {
            return (
              <ul key={index}>
                {block.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            );
          }
          return <p key={index}>{block.text}</p>;
        })}
      </div>
    </article>
  );
}
