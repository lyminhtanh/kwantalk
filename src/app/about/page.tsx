"use client";

import Link from "next/link";
import { BRAND_BLUSH, BRAND_HORN, BRAND_LAVENDER, BRAND_MINT, BRAND_PALETTES } from "@/lib/brand";
import { t, tx } from "@/lib/i18n";
import { BrandMark } from "../brand-mark";
import { useLessons } from "../providers";
import { version } from "../../../package.json";

const SWATCHES: { name: string; value: string; ink: string }[] = [
  { name: "Mint", value: BRAND_MINT, ink: "#0B0B0B" },
  { name: "Deep mint", value: BRAND_PALETTES.light.primary, ink: "#FFFFFF" },
  { name: "Ink", value: BRAND_PALETTES.light.ink, ink: "#FFFFFF" },
  { name: "Paper", value: BRAND_PALETTES.light.bg, ink: "#0B0B0B" },
  { name: "Blush", value: BRAND_BLUSH, ink: "#0B0B0B" },
  { name: "Lavender", value: BRAND_LAVENDER, ink: "#0B0B0B" },
  { name: "Horn", value: BRAND_HORN, ink: "#0B0B0B" },
];

export default function AboutPage() {
  const { uiLang } = useLessons();
  const sections = [
    { title: t(uiLang, "about.nameTitle"), body: t(uiLang, "about.nameBody") },
    { title: t(uiLang, "about.mascotTitle"), body: t(uiLang, "about.mascotBody") },
    { title: t(uiLang, "about.vibeTitle"), body: t(uiLang, "about.vibeBody") },
    { title: t(uiLang, "about.toneTitle"), body: t(uiLang, "about.toneBody") },
  ];

  return (
    <>
      <h1 className="page-title about-title">{t(uiLang, "about.heroTitle")}</h1>
      <p className="page-sub">{t(uiLang, "about.heroLead")}</p>

      <section className="about-banner">
        <BrandMark size={72} />
        <div>
          <div className="about-wordmark">Kwan<span>Talk</span></div>
          <p className="about-tagline">{t(uiLang, "about.tagline")}</p>
        </div>
      </section>

      <div className="about-grid">
        {sections.map((section) => (
          <section className="card about-card" key={section.title}>
            <h2>{section.title}</h2>
            <p>{section.body}</p>
          </section>
        ))}
      </div>

      <section className="card about-card">
        <h2>{t(uiLang, "about.paletteTitle")}</h2>
        <div className="about-swatches">
          {SWATCHES.map((swatch) => (
            <span key={swatch.name} className="about-swatch" style={{ background: swatch.value, color: swatch.ink }}>
              {swatch.name}<br />{swatch.value}
            </span>
          ))}
        </div>
      </section>

      <p className="hint">{tx(uiLang, "about.version", { version })}</p>
      <div className="card-actions">
        <Link className="btn" href="/settings">{t(uiLang, "settings.title")}</Link>
        <Link className="btn" href="/my-lessons">{t(uiLang, "library.title")}</Link>
        <Link className="btn" href="/terms">{t(uiLang, "terms.title")}</Link>
      </div>
    </>
  );
}
