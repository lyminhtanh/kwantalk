"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { deleteAudio, listAudio } from "@/lib/audio-store";
import { prefetchSentences, readCloudConfig } from "@/lib/speech";
import { playSourceAudio, stopSourceAudio } from "@/lib/source-audio";
import { langLabel, lessonLangPair, pairKey, withGrade, type LangPair, type Lesson } from "@/lib/lessons";
import { t, tx } from "@/lib/i18n";
import { readVaultPrefs, readVaultSelected, vaultPairsOf, VAULTS_EVENT, writeVaultSelected } from "@/lib/vaults";
import { useLessons } from "../providers";

function LessonCard({ lesson, hasAudio, onFilterTag, onAudioRemoved }: { lesson: Lesson; hasAudio: boolean; onFilterTag: (tag: string) => void; onAudioRemoved: (lessonId: string) => void }) {
  const { patchLesson, removePair, deleteLesson, playing, openLesson, playLesson, stopPlayback, playOne } = useLessons();
  const [editing, setEditing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [sourcePlaying, setSourcePlaying] = useState(false);
  const { setNotice, voices, uiLang } = useLessons();
  const [canPrefetch, setCanPrefetch] = useState(false);
  const [prefetchProgress, setPrefetchProgress] = useState("");
  const [tagOpen, setTagOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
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
    if (!menuOpen) return;
    const onDown = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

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
    if (!window.confirm(t(uiLang, "card.deleteAudioConfirm"))) return;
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
    setTagOpen(false);
    if (!tag || tags.some((item) => item.toLocaleLowerCase() === tag.toLocaleLowerCase())) return;
    patchLesson(lesson.id, (item) => ({ ...item, tags: [...(item.tags ?? []), tag] }));
  }

  function removeTag(tag: string) {
    patchLesson(lesson.id, (item) => ({ ...item, tags: (item.tags ?? []).filter((item) => item !== tag) }));
  }

  const active = playing?.kind === "lesson" && playing.lessonId === lesson.id;
  const percent = lesson.pairs.length ? ((lesson.completed ? lesson.pairs.length : lesson.currentIndex) / lesson.pairs.length) * 100 : 0;
  const status = lesson.completed ? t(uiLang, "card.completed") : tx(uiLang, "card.atSentence", { n: lesson.currentIndex + 1 });
  // Source is read from what the lesson already records: the sample flag, a stored recording, or a feed import.
  const sourceBadge = lesson.sample
    ? { label: t(uiLang, "card.sourceSample"), className: "source-badge sample" }
    : hasAudio
      ? { label: t(uiLang, "card.sourceRecording"), className: "source-badge" }
      : lesson.source
        ? { label: t(uiLang, "card.sourceFeed"), className: "source-badge" }
        : null;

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

  return (
    <article className="card" data-testid={`lesson-${lesson.title}`}>
      <div className="card-row">
        <span className="cover">{lesson.title.trim().charAt(0).toUpperCase() || "K"}</span>
        <div className="card-main">
          <input className="title-input" aria-label={t(uiLang, "card.lessonName")} value={lesson.title} onChange={(event) => patchLesson(lesson.id, (item) => ({ ...item, title: event.target.value }))} />
          <p>{sourceBadge && <span className={sourceBadge.className}>{sourceBadge.label}</span>}{tx(uiLang, "card.sentences", { count: lesson.pairs.length })} · {status}</p>
          <div className="chips">
            {tags.map((tag) => (
              <span className="chip" key={tag}><button type="button" className="tag-filter-btn" onClick={() => onFilterTag(tag)}>{tag}</button><button type="button" style={{ border: 0, background: "none", cursor: "pointer", padding: "0 0 0 4px" }} aria-label={tx(uiLang, "card.removeTag", { tag })} onClick={() => removeTag(tag)}>×</button></span>
            ))}
            <button type="button" className="link-btn" onClick={() => setTagOpen((value) => !value)}>{t(uiLang, "card.addTag")}</button>
          </div>
          {tagOpen && (
            <input
              autoFocus
              aria-label={t(uiLang, "card.newTagLabel")}
              className="input"
              value={tagDraft}
              onChange={(event) => setTagDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") addTag();
                if (event.key === "Escape") {
                  setTagDraft("");
                  setTagOpen(false);
                }
              }}
              onBlur={addTag}
            />
          )}
        </div>
        <div className="card-menu" ref={menuRef}>
          <button ref={menuButtonRef} type="button" className="icon-btn card-menu-btn" aria-label={t(uiLang, "card.menuLabel")} aria-haspopup="true" aria-expanded={menuOpen} onClick={() => setMenuOpen((value) => !value)}>⋮</button>
          {menuOpen && (
            <div className="overflow-menu">
              {hasAudio && (sourcePlaying
                ? <button type="button" className="menu-item" onClick={() => { closeMenu(); stopSource(); }}>{t(uiLang, "card.stopOriginal")}</button>
                : <button type="button" className="menu-item" onClick={() => { closeMenu(); void playSource(); }}>{t(uiLang, "card.listenOriginal")}</button>)}
              {canPrefetch && <button type="button" className="menu-item" disabled={Boolean(prefetchProgress)} onClick={() => { closeMenu(); void prefetchVoice(); }}>{prefetchProgress ? tx(uiLang, "card.prefetching", { progress: prefetchProgress }) : t(uiLang, "card.prefetch")}</button>}
              <button type="button" className="menu-item" aria-expanded={editing} onClick={() => { closeMenu(); setEditing((value) => !value); }}>{editing ? t(uiLang, "card.done") : t(uiLang, "card.edit")}</button>
              <button type="button" className="menu-item" onClick={() => { closeMenu(); setTagOpen((value) => !value); }}>{t(uiLang, "card.manageTags")}</button>
              <div className="menu-divider" role="separator" />
              {hasAudio && <button type="button" className="menu-item danger" onClick={() => { closeMenu(); void removeAudio(); }}>{t(uiLang, "card.deleteAudio")}</button>}
              <button type="button" className="menu-item danger" onClick={() => { closeMenu(); deleteLesson(lesson); }}>{t(uiLang, "card.deleteLesson")}</button>
            </div>
          )}
        </div>
      </div>
      <div className="bar"><span style={{ width: `${percent}%` }} /></div>
      <div className="card-actions">
        {active
          ? <button className="btn primary" onClick={stopPlayback}>{t(uiLang, "card.pause")}</button>
          : <button className="btn primary" disabled={!lesson.pairs.length} onClick={play}>{lesson.completed ? t(uiLang, "card.playAgain") : lesson.currentIndex > 0 ? t(uiLang, "card.resume") : t(uiLang, "card.playAll")}</button>}
        <button className="btn" onClick={() => openLesson(lesson)}>{t(uiLang, "card.openPlayer")}</button>
      </div>

      {editing && (
        <div>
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

  return (
    <>
      <h1 className="page-title">{t(uiLang, "library.title")}</h1>

      {store.lessons.length > 0 && (
        <>
          {vaultOn && pairs.length > 0 && (
            <div className="chips" role="radiogroup" aria-label={t(uiLang, "library.allVaults")}>
              <button type="button" role="radio" aria-checked={vaultKeySel === "all"} className="chip" onClick={() => chooseVault("all")}>{t(uiLang, "library.allVaults")}</button>
              {pairs.map((pair) => (
                <button key={pairKey(pair)} type="button" role="radio" aria-checked={vaultKeySel === pairKey(pair)} className="chip" onClick={() => chooseVault(pairKey(pair))}>{pairLabel(pair)}</button>
              ))}
            </div>
          )}
          <div className="chips" role="radiogroup" aria-label={t(uiLang, "library.sourceFilterLabel")} style={{ marginBottom: 10 }}>
            <button type="button" role="radio" aria-checked={sourceFilter === "all"} className="chip" onClick={() => setSourceFilter("all")}>{t(uiLang, "library.filterAll")}</button>
            <button type="button" role="radio" aria-checked={sourceFilter === "recording"} className="chip" onClick={() => setSourceFilter("recording")}>{t(uiLang, "library.filterRecording")}</button>
            <button type="button" role="radio" aria-checked={sourceFilter === "in-progress"} className="chip" onClick={() => setSourceFilter("in-progress")}>{t(uiLang, "library.filterInProgress")}</button>
          </div>
          <input
            aria-label={t(uiLang, "library.searchLabel")}
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t(uiLang, "library.searchPlaceholder")}
          />
          <div className="section-head">
            <h2>{t(uiLang, "library.lessons")} <span className="muted">{visible.length}</span></h2>
            <select className="sort-select" aria-label={t(uiLang, "library.sortLabel")} value={sortKey} onChange={(event) => setSortKey(event.target.value as typeof sortKey)}>
              <option value="saved">{t(uiLang, "library.sortSaved")}</option>
              <option value="newest">{t(uiLang, "library.sortNewest")}</option>
              <option value="oldest">{t(uiLang, "library.sortOldest")}</option>
              <option value="title">{t(uiLang, "library.sortTitle")}</option>
            </select>
          </div>
        </>
      )}

      {store.lessons.length === 0
        ? <div className="card empty">{t(uiLang, "library.empty")}</div>
        : visible.length === 0
          ? <div className="card empty">{t(uiLang, "library.noResults")}</div>
          : visible.map((lesson) => <LessonCard key={lesson.id} lesson={lesson} hasAudio={audioIds.has(lesson.id)} onFilterTag={filterTag} onAudioRemoved={audioRemoved} />)}

      {difficult.length > 0 && (
        <>
          <div className="section-head">
            <h2>{t(uiLang, "library.difficult")} <span className="muted">{difficult.length}</span></h2>
            {playing?.kind === "difficult"
              ? <button type="button" className="btn" onClick={stopPlayback}>{t(uiLang, "library.stop")}</button>
              : <button type="button" className="btn" onClick={playDifficult}>{t(uiLang, "library.playDifficult")}</button>}
          </div>
          {difficult.map(({ lesson, pair }) => {
            const pairIndex = lesson.pairs.findIndex((value) => value.id === pair.id);
            return (
              <div className="hard-item" key={pair.id}>
                <button type="button" className="btn" aria-label={tx(uiLang, "library.practiceSentence", { text: pair.english })} onClick={() => playOne(lesson, pairIndex)}>▶</button>
                <div style={{ flex: 1 }}><strong>{pair.english}</strong><p>{pair.vietnamese.trim() || t(uiLang, "library.noTranslation")}</p><small>{lesson.title}</small></div>
                <button type="button" className="btn" onClick={() => patchLesson(lesson.id, (item) => ({ ...item, pairs: item.pairs.map((value) => (value.id === pair.id ? withGrade(value, true, Date.now()) : value)) }))}>{t(uiLang, "library.pairOk")}</button>
              </div>
            );
          })}
        </>
      )}
    </>
  );
}
