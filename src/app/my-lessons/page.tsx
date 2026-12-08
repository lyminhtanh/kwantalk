"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { deleteAudio, listAudio } from "@/lib/audio-store";
import { prefetchSentences, readCloudConfig } from "@/lib/speech";
import { playSourceAudio, stopSourceAudio } from "@/lib/source-audio";
import { langLabel, lessonLangPair, pairKey, withGrade, type LangPair, type Lesson } from "@/lib/lessons";
import { t, tx } from "@/lib/i18n";
import { readVaultPrefs, readVaultSelected, vaultPairsOf, VAULTS_EVENT, writeVaultSelected } from "@/lib/vaults";
import { BrandMark } from "../brand-mark";
import { useLessons } from "../providers";

function IconMic() {
  return (
    <svg className="lib-icon-16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="5.5" y="2.25" width="5" height="7.25" rx="2.5" />
      <path d="M3.25 7.75a4.75 4.75 0 0 0 9.5 0M8 12.5v2" />
    </svg>
  );
}

function IconText() {
  return (
    <svg className="lib-icon-16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3.5 3.5h9M3.5 6.8h9M3.5 10.1h6" />
    </svg>
  );
}

function IconSearch() {
  return (
    <svg className="lib-icon-14" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden="true">
      <circle cx="7.2" cy="7.2" r="4.2" />
      <path d="M10.3 10.3l2.9 2.9" />
    </svg>
  );
}

function IconDots() {
  return (
    <svg className="lib-icon-16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true">
      <circle cx="8" cy="3.5" r="1.25" />
      <circle cx="8" cy="8" r="1.25" />
      <circle cx="8" cy="12.5" r="1.25" />
    </svg>
  );
}

function LessonCard({ lesson, hasAudio, onFilterTag, onAudioRemoved }: { lesson: Lesson; hasAudio: boolean; onFilterTag: (tag: string) => void; onAudioRemoved: (lessonId: string) => void }) {
  const { patchLesson, removePair, deleteLesson, playing, openLesson, playLesson, stopPlayback, playOne } = useLessons();
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [sourcePlaying, setSourcePlaying] = useState(false);
  const { setNotice, voices, uiLang } = useLessons();
  const [canPrefetch, setCanPrefetch] = useState(false);
  const [prefetchProgress, setPrefetchProgress] = useState("");
  const [tagPanelOpen, setTagPanelOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const [confirmKind, setConfirmKind] = useState<"lesson" | "audio" | "reset" | null>(null);
  const tagInputRef = useRef<HTMLInputElement>(null);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const tags = lesson.tags ?? [];

  useEffect(() => {
    const config = readCloudConfig();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the setting is only known on the client
    setCanPrefetch(config.enabled && config.storeClips && Boolean(config.url) && Boolean(config.key) && lessonLangPair(lesson).practice === "en");
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the lesson pair does not change while this card is open
  }, []);

  async function prefetchVoice() {
    setPrefetchProgress("0/…");
    try {
      const result = await prefetchSentences(lesson.pairs.map((pair) => pair.english), voices.en, (done, total) => setPrefetchProgress(`${done}/${total}`));
      if (result.stoppedBy === "quota") setNotice(tx(uiLang, "card.prefetchQuota", { fetched: result.fetched }));
      else if (result.stoppedBy === "offline") setNotice(tx(uiLang, "card.prefetchOffline", { fetched: result.fetched }));
      else if (result.stoppedBy === "error") setNotice(tx(uiLang, "card.prefetchError", { fetched: result.fetched }));
      else setNotice(result.fetched ? tx(uiLang, "card.prefetchDone", { fetched: result.fetched }) : t(uiLang, "card.prefetchAllStored"));
    } catch (error) {
      console.error("Could not prefetch the voice", error);
      setNotice(t(uiLang, "card.prefetchFail"));
    } finally {
      setPrefetchProgress("");
    }
  }

  useEffect(() => () => stopSourceAudio(), []);

  useEffect(() => {
    if (!menuOpen && !confirmKind && !tagPanelOpen) return;
    const onDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
        setConfirmKind(null);
        setTagPanelOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setConfirmKind(null);
        setTagPanelOpen(false);
        setTagDraft("");
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen, confirmKind, tagPanelOpen]);

  useEffect(() => {
    if (confirmKind) confirmCancelRef.current?.focus();
  }, [confirmKind]);

  const closeMenu = () => setMenuOpen(false);

  async function playSource(clip?: { startMs: number; endMs: number }) {
    try {
      stopPlayback();
      setSourcePlaying(true);
      const ok = await playSourceAudio(lesson.id, clip, () => setSourcePlaying(false));
      if (!ok) {
        onAudioRemoved(lesson.id);
        setSourcePlaying(false);
      }
    } catch (error) {
      console.error("Could not play the recording", error);
      setNotice(t(uiLang, "card.playFail"));
      setSourcePlaying(false);
    }
  }

  function stopSource() {
    stopSourceAudio();
    setSourcePlaying(false);
  }

  async function removeAudio() {
    stopSource();
    try {
      await deleteAudio(lesson.id);
      onAudioRemoved(lesson.id);
    } catch (error) {
      console.error("Could not delete the recording", error);
      setNotice(t(uiLang, "card.deleteAudioFail"));
    }
  }

  function addTag() {
    const tag = tagDraft.trim();
    setTagDraft("");
    if (tag && !tags.some((item) => item.toLocaleLowerCase() === tag.toLocaleLowerCase())) {
      patchLesson(lesson.id, (item) => ({ ...item, tags: [...(item.tags ?? []), tag] }));
    }
    tagInputRef.current?.focus();
  }

  function cancelTagPanel() {
    setTagDraft("");
    setTagPanelOpen(false);
    menuButtonRef.current?.focus();
  }

  function openConfirm(kind: "lesson" | "audio" | "reset") {
    setMenuOpen(false);
    setTagPanelOpen(false);
    setConfirmKind(kind);
  }

  function cancelConfirm() {
    setConfirmKind(null);
    menuButtonRef.current?.focus();
  }

  function removeTag(tag: string) {
    patchLesson(lesson.id, (item) => ({ ...item, tags: (item.tags ?? []).filter((item) => item !== tag) }));
  }

  const active = playing?.kind === "lesson" && playing.lessonId === lesson.id;
  const started = lesson.completed || lesson.currentIndex > 0;
  const percent = lesson.pairs.length ? ((lesson.completed ? lesson.pairs.length : lesson.currentIndex) / lesson.pairs.length) * 100 : 0;
  const status = lesson.completed
    ? t(uiLang, "card.completed")
    : started
      ? tx(uiLang, "card.atSentenceOf", { n: lesson.currentIndex + 1, total: lesson.pairs.length })
      : t(uiLang, "card.notStarted");
  // The face shows a source pill only for a sample or a stored recording (PO-L2), and only when it differs from the title (PO-M3).
  const sourceLabel = lesson.sample
    ? t(uiLang, "card.sourceSample")
    : hasAudio
      ? t(uiLang, "card.sourceRecording")
      : null;
  const showSourcePill = Boolean(sourceLabel && sourceLabel.trim().toLowerCase() !== lesson.title.trim().toLowerCase());

  function resetProgress() {
    patchLesson(lesson.id, (item) => ({ ...item, currentIndex: 0, completed: false }));
  }

  function play() {
    openLesson(lesson);
    playLesson(lesson);
  }

  function movePair(index: number, direction: -1 | 1) {
    patchLesson(lesson.id, (item) => {
      const next = index + direction;
      if (next < 0 || next >= item.pairs.length) return item;
      const pairs = [...item.pairs];
      [pairs[index], pairs[next]] = [pairs[next], pairs[index]];
      return { ...item, pairs };
    });
  }

  function editPair(pairId: string, field: "english" | "vietnamese", value: string) {
    patchLesson(lesson.id, (item) => ({
      ...item,
      pairs: item.pairs.map((pair) => {
        if (pair.id !== pairId || pair[field] === value) return pair;
        const edited = { ...pair, [field]: value };
        delete edited.stats;
        delete edited.review;
        delete edited.attempts;
        return edited;
      }),
    }));
  }

  const confirmText = confirmKind === "lesson"
    ? tx(uiLang, "card.confirmDeleteLessonText", { title: lesson.title })
    : confirmKind === "audio"
      ? tx(uiLang, "card.confirmDeleteAudioText", { title: lesson.title })
      : tx(uiLang, "card.confirmResetText", { title: lesson.title });
  const confirmLabel = confirmKind === "lesson"
    ? t(uiLang, "card.confirmDeleteLesson")
    : confirmKind === "audio"
      ? t(uiLang, "card.confirmDeleteAudio")
      : t(uiLang, "card.resetProgress");

  return (
    <article className="card lib-card" data-testid={`lesson-${lesson.title}`} ref={menuRef}>
      <div className="lib-card-row">
        <div className="lib-tile" title={sourceLabel ?? undefined}>{hasAudio ? <IconMic /> : <IconText />}</div>
        <div className="lib-card-main">
          <div className="lib-title-row">
            {editing
              ? <input className="title-input lib-title lib-title-input" aria-label={t(uiLang, "card.lessonName")} value={lesson.title} onChange={(event) => patchLesson(lesson.id, (item) => ({ ...item, title: event.target.value }))} />
              : <h3 className="lib-title">{lesson.title}</h3>}
            <button ref={menuButtonRef} type="button" className="lib-dots" aria-label={t(uiLang, "card.menuLabel")} aria-haspopup="true" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}><IconDots />{t(uiLang, "card.more")}</button>
          </div>
          <p className="lib-meta">
            <span>{tx(uiLang, "card.sentences", { count: lesson.pairs.length })}</span>
            <span aria-hidden="true">·</span>
            <span className={started ? "lib-meta-status" : undefined}>{status}</span>
            {showSourcePill && <span className="lib-source-pill">{sourceLabel}</span>}
          </p>
          {started && (
            <div className="lib-progress" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>
          )}
          {tags.length > 0 && (
            <div className="lib-tags">
              {tags.map((tag) => (
                <button type="button" className="lib-tag" key={tag} onClick={() => onFilterTag(tag)}>{tag}</button>
              ))}
            </div>
          )}
          {active
            ? <button type="button" className="lib-play started" onClick={stopPlayback}>{t(uiLang, "library.stop")}</button>
            : <button type="button" className={started ? "lib-play started" : "lib-play"} disabled={!lesson.pairs.length} onClick={play}>{lesson.completed ? t(uiLang, "card.playAgain") : started ? t(uiLang, "card.resume") : t(uiLang, "card.playShort")}</button>}
        </div>
      </div>
      {menuOpen && (
        <div className="lib-menu">
          {hasAudio && (sourcePlaying
            ? <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); stopSource(); }}>{t(uiLang, "card.stopOriginal")}</button>
            : <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); void playSource(); }}>{t(uiLang, "card.listenOriginal")}</button>)}
          <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); openLesson(lesson); }}>{t(uiLang, "card.openPlayer")}</button>
          <button type="button" className="lib-menu-item" aria-expanded={editing} onClick={() => { closeMenu(); setEditing((value) => !value); }}>{editing ? t(uiLang, "card.done") : t(uiLang, "card.edit")}</button>
          {started && !active && <button type="button" className="lib-menu-item" onClick={() => openConfirm("reset")}>{t(uiLang, "card.resetProgress")}</button>}
          {canPrefetch && <button type="button" className="lib-menu-item" disabled={Boolean(prefetchProgress)} onClick={() => { closeMenu(); void prefetchVoice(); }}>{prefetchProgress ? tx(uiLang, "card.prefetching", { progress: prefetchProgress }) : t(uiLang, "card.prefetch")}</button>}
          <button type="button" className="lib-menu-item" aria-expanded={tagPanelOpen} onClick={() => { closeMenu(); setTagPanelOpen((value) => !value); }}>{t(uiLang, "card.manageTags")}</button>
          <div className="lib-menu-danger">
            {hasAudio && <button type="button" className="lib-menu-item danger" onClick={() => openConfirm("audio")}>{t(uiLang, "card.deleteAudio")}</button>}
            <button type="button" className="lib-menu-item danger" onClick={() => openConfirm("lesson")}>{t(uiLang, "card.deleteLesson")}</button>
          </div>
        </div>
      )}

      {confirmKind && (
        <div className="lib-confirm">
          <p className="lib-confirm-text">{confirmText}</p>
          <div className="lib-confirm-actions">
            <button ref={confirmCancelRef} type="button" className="lib-confirm-btn cancel" onClick={cancelConfirm}>{t(uiLang, "card.confirmKeep")}</button>
            <button
              type="button"
              className="lib-confirm-btn danger"
              onClick={() => {
                const kind = confirmKind;
                setConfirmKind(null);
                if (kind === "lesson") deleteLesson(lesson);
                else if (kind === "audio") void removeAudio();
                else resetProgress();
                if (kind !== "lesson") menuButtonRef.current?.focus();
              }}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      )}

      {tagPanelOpen && (
        <div className="lib-tag-panel">
          <p className="lib-tag-panel-title">{t(uiLang, "card.manageTags")}</p>
          {tags.map((tag) => (
            <div className="lib-tag-row" key={tag}>
              <span className="lib-tag-name">{tag}</span>
              <button type="button" className="lib-tag-delete" onClick={() => removeTag(tag)}>{tx(uiLang, "card.removeTag", { tag })}</button>
            </div>
          ))}
          <div className="lib-tag-form">
            <input
              ref={tagInputRef}
              autoFocus
              aria-label={t(uiLang, "card.newTagLabel")}
              className="lib-tag-input"
              value={tagDraft}
              onChange={(event) => setTagDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") addTag();
                if (event.key === "Escape") cancelTagPanel();
              }}
            />
            <button type="button" className="lib-tag-add" onClick={addTag}>{t(uiLang, "card.addTagButton")}</button>
            <button type="button" className="lib-tag-cancel" onClick={cancelTagPanel}>{t(uiLang, "card.cancel")}</button>
          </div>
        </div>
      )}

      {editing && (
        <div className="lib-editing">
          {lesson.pairs.map((pair, index) => (
            <div className="pair-row" key={pair.id}>
              <span className="pair-index">{index + 1}</span>
              <div className="pair-fields">
                <input aria-label={tx(uiLang, "card.editPractice", { n: index + 1 })} value={pair.english} onChange={(event) => editPair(pair.id, "english", event.target.value)} />
                <input aria-label={tx(uiLang, "card.editMeaning", { n: index + 1 })} value={pair.vietnamese} onChange={(event) => editPair(pair.id, "vietnamese", event.target.value)} />
              </div>
              <div className="pair-tools">
                {hasAudio && pair.clip && <button onClick={() => void playSource(pair.clip)} aria-label={tx(uiLang, "card.listenClip", { n: index + 1 })} title={tx(uiLang, "card.listenClip", { n: index + 1 })}>🎧</button>}
                <button onClick={() => playOne(lesson, index)} disabled={!pair.english.trim()} aria-label={tx(uiLang, "card.practiceOne", { n: index + 1 })}>▶</button>
                <button onClick={() => movePair(index, -1)} disabled={index === 0} aria-label={t(uiLang, "card.moveUp")}>↑</button>
                <button onClick={() => movePair(index, 1)} disabled={index === lesson.pairs.length - 1} aria-label={t(uiLang, "card.moveDown")}>↓</button>
                <button onClick={() => removePair(lesson.id, pair.id)} aria-label={t(uiLang, "card.deleteSentence")}>×</button>
              </div>
            </div>
          ))}
          <button className="btn" onClick={() => patchLesson(lesson.id, (item) => ({ ...item, pairs: [...item.pairs, { id: crypto.randomUUID(), english: "", vietnamese: "", difficult: false }] }))}>{t(uiLang, "card.addSentence")}</button>
        </div>
      )}
    </article>
  );
}

const normalizeForSearch = (value: string): string =>
  value.toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");

function matchesQuery(lesson: Lesson, query: string): boolean {
  const haystack = normalizeForSearch([
    lesson.title,
    ...(lesson.tags ?? []),
    ...lesson.pairs.flatMap((pair) => [pair.english, pair.vietnamese]),
  ].join(" "));
  return normalizeForSearch(query).split(/\s+/).filter(Boolean).every((token) => haystack.includes(token));
}

export default function LibraryPage() {
  const { store, playing, playDifficult, playOne, stopPlayback, patchLesson, uiLang } = useLessons();
  const [vaultOn, setVaultOn] = useState(false);
  const [vaultKeySel, setVaultKeySel] = useState("all");
  const [query, setQuery] = useState("");
  const [audioIds, setAudioIds] = useState<ReadonlySet<string>>(new Set());
  const [sourceFilter, setSourceFilter] = useState<"all" | "recording" | "in-progress">("all");
  const [sortKey, setSortKey] = useState<"saved" | "newest" | "oldest" | "title">("saved");
  const [filterOpen, setFilterOpen] = useState(false);
  const [difficultOpen, setDifficultOpen] = useState(false);

  useEffect(() => {
    const read = () => {
      setVaultOn(readVaultPrefs().enabled);
      setVaultKeySel(readVaultSelected());
    };
    read();
    window.addEventListener(VAULTS_EVENT, read);
    return () => window.removeEventListener(VAULTS_EVENT, read);
  }, []);

  useEffect(() => {
    let alive = true;
    listAudio().then((items) => {
      if (alive) setAudioIds(new Set(items.map((item) => item.lessonId)));
    }).catch((error: unknown) => console.error("Could not list the recordings", error));
    return () => {
      alive = false;
    };
  }, []);

  const pairs = useMemo(() => vaultPairsOf(store.lessons), [store.lessons]);
  const searching = query.trim().length > 0;
  const inVault = (lesson: Lesson) => !vaultOn || vaultKeySel === "all" || pairKey(lessonLangPair(lesson)) === vaultKeySel;
  const inSourceFilter = (lesson: Lesson) =>
    sourceFilter === "all" ||
    (sourceFilter === "recording" ? audioIds.has(lesson.id) : lesson.currentIndex > 0 && !lesson.completed);
  const filtered = store.lessons.filter((lesson) => inVault(lesson) && inSourceFilter(lesson) && (!searching || matchesQuery(lesson, query)));
  const visible = sortKey === "saved"
    ? filtered
    : [...filtered].sort((a, b) => sortKey === "title"
      ? a.title.trim().localeCompare(b.title.trim(), uiLang)
      : (Date.parse(a.createdAt) - Date.parse(b.createdAt)) * (sortKey === "newest" ? -1 : 1));
  const difficult = useMemo(
    () => (searching
      ? []
      : store.lessons.flatMap((lesson) => lesson.pairs.filter((pair) => pair.difficult).map((pair) => ({ lesson, pair }))).filter(({ lesson }) => inVault(lesson) && inSourceFilter(lesson))),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inVault and inSourceFilter read page state
    [store.lessons, searching, vaultOn, vaultKeySel, sourceFilter, audioIds],
  );

  /** Clicking a tag chip searches that tag; clicking the active tag clears the search again. */
  function filterTag(tag: string) {
    setQuery((current) => (current.trim() === tag ? "" : tag));
  }

  function audioRemoved(lessonId: string) {
    setAudioIds((current) => {
      const next = new Set(current);
      next.delete(lessonId);
      return next;
    });
  }
  const pairLabel = (pair: LangPair): string => `${langLabel(pair.meaning, uiLang)}–${langLabel(pair.practice, uiLang)}`;

  function chooseVault(key: string) {
    setVaultKeySel(key);
    writeVaultSelected(key);
  }

  function clearFilters() {
    setQuery("");
    setSourceFilter("all");
    chooseVault("all");
  }

  const filterParts: string[] = [];
  if (vaultOn && vaultKeySel !== "all") {
    const pair = pairs.find((item) => pairKey(item) === vaultKeySel);
    if (pair) filterParts.push(pairLabel(pair));
  }
  if (sourceFilter === "recording") filterParts.push(t(uiLang, "library.filterRecording"));
  else if (sourceFilter === "in-progress") filterParts.push(t(uiLang, "library.filterInProgress"));
  if (sortKey === "newest") filterParts.push(t(uiLang, "library.sortNewest"));
  else if (sortKey === "oldest") filterParts.push(t(uiLang, "library.sortOldest"));
  else if (sortKey === "title") filterParts.push(t(uiLang, "library.sortTitle"));
  const filterSummary = filterParts.length > 0
    ? `${t(uiLang, "library.filterButton")} · ${filterParts.join(" · ")}`
    : t(uiLang, "library.filterButton");

  const isInProgress = (lesson: Lesson) => lesson.currentIndex > 0 && !lesson.completed;
  const inProgressLessons = visible.filter(isInProgress);
  const restLessons = visible.filter((lesson) => !isInProgress(lesson));
  const renderCard = (lesson: Lesson) => (
    <LessonCard key={lesson.id} lesson={lesson} hasAudio={audioIds.has(lesson.id)} onFilterTag={filterTag} onAudioRemoved={audioRemoved} />
  );

  return (
    <div className="library-page">
      <header className="lib-header">
        <div className="lib-header-text">
          <h1 className="lib-title-page">{t(uiLang, "library.title")}</h1>
          <p className="lib-subtitle">{tx(uiLang, "library.subtitleCount", { count: visible.length })}</p>
        </div>
        <div className="lib-header-actions">
          {store.lessons.length > 0 && <Link className="lib-add" href="/import">{t(uiLang, "nav.addLesson")}</Link>}
          <Link className="lib-gear" href="/settings" aria-label={t(uiLang, "settings.title")}>⚙</Link>
        </div>
      </header>

      {store.lessons.length > 0 && (
        <>
          <div className="lib-search-wrap">
            <span className="lib-search-icon"><IconSearch /></span>
            <input
              aria-label={t(uiLang, "library.searchLabel")}
              className="lib-search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t(uiLang, "library.searchPlaceholder")}
            />
          </div>
          <button type="button" className="lib-filter-btn" aria-expanded={filterOpen} onClick={() => setFilterOpen((value) => !value)}>{filterSummary}<span className={`lib-chevron${filterOpen ? " open" : ""}`} aria-hidden="true">▾</span></button>
          {filterOpen && (
            <div className="lib-filter-panel">
              {vaultOn && pairs.length > 0 && (
                <div className="lib-pills" role="radiogroup" aria-label={t(uiLang, "library.allVaults")}>
                  <button type="button" role="radio" aria-checked={vaultKeySel === "all"} className="lib-pill" onClick={() => chooseVault("all")}>{t(uiLang, "library.allVaults")}</button>
                  {pairs.map((pair) => (
                    <button key={pairKey(pair)} type="button" role="radio" aria-checked={vaultKeySel === pairKey(pair)} className="lib-pill" onClick={() => chooseVault(pairKey(pair))}>{pairLabel(pair)}</button>
                  ))}
                </div>
              )}
              <div className="lib-pills" role="radiogroup" aria-label={t(uiLang, "library.sourceFilterLabel")}>
                <button type="button" role="radio" aria-label={t(uiLang, "library.filterAllAria")} aria-checked={sourceFilter === "all"} className="lib-pill" onClick={() => setSourceFilter("all")}>{t(uiLang, "library.filterAll")}</button>
                <button type="button" role="radio" aria-checked={sourceFilter === "recording"} className="lib-pill" onClick={() => setSourceFilter("recording")}>{t(uiLang, "library.filterRecording")}</button>
                <button type="button" role="radio" aria-checked={sourceFilter === "in-progress"} className="lib-pill" onClick={() => setSourceFilter("in-progress")}>{t(uiLang, "library.filterInProgress")}</button>
              </div>
              <select className="lib-sort" aria-label={t(uiLang, "library.sortLabel")} value={sortKey} onChange={(event) => setSortKey(event.target.value as typeof sortKey)}>
                <option value="saved">{t(uiLang, "library.sortSaved")}</option>
                <option value="newest">{t(uiLang, "library.sortNewest")}</option>
                <option value="oldest">{t(uiLang, "library.sortOldest")}</option>
                <option value="title">{t(uiLang, "library.sortTitle")}</option>
              </select>
            </div>
          )}
        </>
      )}

      <section className="lib-list">
        {store.lessons.length === 0
          ? (
            <div className="card lib-card lib-empty">
              <BrandMark size={72} />
              <p>{t(uiLang, "library.empty")}</p>
              <Link className="lib-cta" href="/import">{t(uiLang, "nav.addLesson")}</Link>
            </div>
          )
          : visible.length === 0
            ? (
              <div className="card lib-card lib-empty">
                <p>{t(uiLang, "library.noResults")}</p>
                <p className="lib-empty-hint">{t(uiLang, "library.noResultsHint")}</p>
                <button type="button" className="lib-cta" onClick={clearFilters}>{t(uiLang, "library.clearFilters")}</button>
              </div>
            )
            : searching
              ? visible.map(renderCard)
              : (
                <>
                  {inProgressLessons.length > 0 && (
                    <>
                      <h2 className="lib-section-title">{t(uiLang, "library.inProgressHeading")}</h2>
                      {inProgressLessons.map(renderCard)}
                    </>
                  )}
                  {difficult.length > 0 && (
                    <article className="card lib-card lib-difficult-card">
                      <h3 className="lib-difficult-title">{t(uiLang, "library.difficult")}</h3>
                      <p className="lib-difficult-sub">{tx(uiLang, "library.difficultSubtitle", { count: difficult.length })}</p>
                      <div className="lib-difficult-actions">
                        <button type="button" className="lib-btn-secondary" aria-expanded={difficultOpen} onClick={() => setDifficultOpen((value) => !value)}>{t(uiLang, "library.viewDifficult")}</button>
                        {playing?.kind === "difficult"
                          ? <button type="button" className="lib-btn-primary" onClick={stopPlayback}>{t(uiLang, "library.stop")}</button>
                          : <button type="button" className="lib-btn-primary" onClick={playDifficult}>{t(uiLang, "library.playDifficult")}</button>}
                      </div>
                      {difficultOpen && (
                        <div className="lib-difficult-list">
                          {difficult.map(({ lesson, pair }) => {
                            const pairIndex = lesson.pairs.findIndex((value) => value.id === pair.id);
                            return (
                              <div className="hard-item" key={pair.id}>
                                <button type="button" className="lib-hard-listen" onClick={() => playOne(lesson, pairIndex)}>{t(uiLang, "library.listenShort")}</button>
                                <div className="lib-hard-text">
                                  <p className="lib-hard-en">{pair.english}</p>
                                  <p className="lib-hard-vi">{pair.vietnamese.trim() || t(uiLang, "library.noTranslation")}</p>
                                  <p className="lib-hard-lesson">{lesson.title}</p>
                                </div>
                                <button type="button" className="lib-hard-ok" onClick={() => patchLesson(lesson.id, (item) => ({ ...item, pairs: item.pairs.map((value) => (value.id === pair.id ? withGrade(value, true, Date.now()) : value)) }))}>{t(uiLang, "library.pairOk")}</button>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </article>
                  )}
                  {restLessons.length > 0 && (
                    <>
                      <h2 className="lib-section-title">{t(uiLang, "library.allHeading")}</h2>
                      {restLessons.map(renderCard)}
                    </>
                  )}
                </>
              )}
      </section>
    </div>
  );
}
