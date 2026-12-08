import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TermsView } from "./terms-view";

function readTerms(file: string): string {
  return readFileSync(join(process.cwd(), "docs/legal", file), "utf8");
}

function updatedDate(source: string): string {
  const match = source.match(/(?:Cập nhật lần cuối|Last updated):\s*(\d{2}\/\d{2}\/\d{4})/);
  if (!match) throw new Error("terms source is missing its update date");
  return match[1];
}

export default function TermsPage() {
  const vi = readTerms("terms.vi.md");
  const en = readTerms("terms.en.md");
  const date = updatedDate(vi);
  if (updatedDate(en) !== date) throw new Error("terms.vi.md and terms.en.md update dates differ");
  return <TermsView vi={vi} en={en} date={date} />;
}
