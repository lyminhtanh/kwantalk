"use client";

import Link from "next/link";
import type { Ref } from "react";
import { linkedDevice, hasLmtClip, downloadLmt } from "@/lib/lmt-voice";
import { startTransition, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { deleteAudio, getAudio, listAudio, MAX_TOTAL_BYTES, saveAudio, totalAudioBytes } from "@/lib/audio-store";
import { buildLessonExport } from "@/lib/backup";
import { makeShareLink } from "@/lib/share-link";
import { readCloudConfig } from "@/lib/speech";
import { playSourceAudio, stopSourceAudio } from "@/lib/source-audio";
import { duplicateLesson, editPairText, langLabel, lessonLangPair, pairKey, withGrade, type LangPair, type Lesson } from "@/lib/lessons";
import { formatQuotaReset, t, tx } from "@/lib/i18n";
import { clearLibraryPrefs, readLibraryPrefs, writeLibraryPrefs, LIBRARY_PREFS_EVENT, LIBRARY_PREFS_DEFAULTS, type LibraryPrefs, type LibrarySortKey, type LibrarySourceFilter } from "@/lib/library-prefs";
import { readVaultPrefs, readVaultSelected, vaultPairsOf, VAULTS_EVENT, writeVaultSelected } from "@/lib/vaults";
import { allTextsStored, listClips } from "@/lib/voice-cache";
import { BrandMark } from "../brand-mark";
import { Icon } from "../icon-set";
import { LessonVisualPreview } from "../sentence-rich";
import { useLessons } from "../providers";
import { useDialogFocus } from "../use-dialog-focus";

function autosize(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${el.scrollHeight}px`;
}

function LessonCard({ lesson, hasAudio, downloaded, onFilterTag, onAudioRemoved, onAudioAdded, onPrefetchDone }: { lesson: Lesson; hasAudio: boolean; downloaded: boolean; onFilterTag: (tag: string) => void; onAudioRemoved: (lessonId: string) => void; onAudioAdded: (lessonId: string) => void; onPrefetchDone: () => void }) {
  const { patchLesson, removePair, deleteLesson, playing, openLesson, playLesson, stopPlayback, playOne, setStore, store, removedAudio, markAudioRemoved, clearAudioRemoved, undoRemoveAudio } = useLessons();
  const [editing, setEditing] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAnchor, setMenuAnchor] = useState<{ x: number; y: number } | null>(null);
  const [buttonRect, setButtonRect] = useState<{ x: number; y: number; top: number } | null>(null);
  const [tagScopeMenu, setTagScopeMenu] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<"lesson" | "audio" | null>(null);
  const menuRef = useRef<HTMLElement>(null);
  const menuPanelRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const deleteCancelRef = useRef<HTMLButtonElement>(null);
  const audioRemoveTimer = useRef<number | null>(null);
  // ADR 0127: delete confirmation is a real modal (scrim, focus trap, Esc
  // closes, focus starts on the safe cancel and returns on close) instead of
  // an inline box in the card (supersedes the inline scroll-into-view of ADR 0101).
  const deleteDialogRef = useDialogFocus(Boolean(confirmDelete), () => setConfirmDelete(null));
  // Audit C2: focus lands on the safe cancel explicitly on open, not only via
  // the shared trap's first-focusable rule.
  useEffect(() => { if (confirmDelete) deleteCancelRef.current?.focus(); }, [confirmDelete]);
  const [sourcePlaying, setSourcePlaying] = useState(false);
  const { setNotice, voices, uiLang, prefetchVoiceClips } = useLessons();
  const [canPrefetch, setCanPrefetch] = useState(false);
  const [prefetchProgress, setPrefetchProgress] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const tags = lesson.tags ?? [];

  useEffect(() => {
    const config = readCloudConfig();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the setting is only known on the client
    setCanPrefetch(Boolean(linkedDevice()) || (config.enabled && config.storeClips && Boolean(config.url) && Boolean(config.key) && lessonLangPair(lesson).practice === "en"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the lesson pair does not change while this card is open
  }, []);

  async function prefetchVoice() {
    setPrefetchProgress("0/…");
    try {
      const progress = (done: number, total: number) => setPrefetchProgress(`${done}/${total}`);
      const practice = lesson.pairs.map(pair => pair.english);
      const languages = lessonLangPair(lesson);
      const linked = linkedDevice();
      const result = linked
        ? await downloadLmt(practice, languages.practice, progress)
        : await prefetchVoiceClips(practice, voices.en, progress);
      if (linked && !result.stoppedBy) {
        const meaning = await downloadLmt(lesson.pairs.map(pair => pair.vietnamese), languages.meaning, progress);
        result.fetched += meaning.fetched;
        result.stoppedBy = meaning.stoppedBy;
      }
      if (result.stoppedBy === "quota") setNotice(tx(uiLang, "card.prefetchQuota", { fetched: result.fetched, reset: formatQuotaReset(uiLang) }));
      else if (result.stoppedBy === "offline") setNotice(tx(uiLang, "card.prefetchOffline", { fetched: result.fetched }));
      else if (result.stoppedBy === "error") setNotice(tx(uiLang, "card.prefetchError", { fetched: result.fetched }));
      else setNotice(result.fetched ? tx(uiLang, "card.prefetchDone", { fetched: result.fetched }) : t(uiLang, "card.prefetchAllStored"));
    } catch (error) {
      console.error("Could not prefetch the voice", error);
      setNotice(t(uiLang, "card.prefetchFail"));
    } finally {
      setPrefetchProgress("");
      onPrefetchDone();
    }
  }

  useEffect(() => () => stopSourceAudio(), []);

  useEffect(() => {
    if (!menuOpen) return;
    // ADR 0121: menu body scrolls internally and the danger group is pinned as
    // its footer; bring that pinned footer into view so Xóa bài is never below the fold.
    // ADR 0127: the menu is a fixed bottom sheet (globals.css), so the pinned
    // danger footer is inside the viewport at open wherever the card sits on
    // the page — no page-scroll correction needed (measured at 390x844).
    const onDown = (event: PointerEvent) => {
      // ADR 0127: containment is the sheet panel, not the whole card — the
      // backdrop lives inside the card element, so card-containment never
      // fired for backdrop taps and the backdrop swallowed the first tap
      // (tabbar links hung under it in e2e). Closing on pointerdown also
      // unmounts the backdrop before the click lands, so the tap reaches
      // whatever is underneath.
      if (menuPanelRef.current && !menuPanelRef.current.contains(event.target as Node)) setMenuOpen(false);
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

  useLayoutEffect(() => {
    if (!menuOpen || !buttonRect) return;
    const el = menuRef.current;
    if (!el) return;
    const { x: btnX, y: btnBottom, top: btnTop } = buttonRect;
    const mh = el.scrollHeight;
    const spaceBelow = window.innerHeight - btnBottom - 12;
    const spaceAbove = btnTop - 12;
    const menuX = Math.max(0, btnX);
    let menuY: number;
    if (spaceBelow >= mh) {
        menuY = btnBottom;
    } else if (spaceAbove >= mh) {
        menuY = btnTop - mh;
    } else {
        menuY = Math.max(0, btnBottom);
    }
    setMenuAnchor({ x: menuX, y: menuY });
  }, [menuOpen, buttonRect]);

  useEffect(() => {
    if (!removedAudio && audioRemoveTimer.current !== null) {
      window.clearTimeout(audioRemoveTimer.current);
      audioRemoveTimer.current = null;
    }
  }, [removedAudio]);

  const closeMenu = () => { setMenuOpen(false); setMenuAnchor(null); setTagScopeMenu(null); setExportOpen(false); };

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
    markAudioRemoved(lesson.id);
    audioRemoveTimer.current = window.setTimeout(async () => {
      try {
        await deleteAudio(lesson.id);
      } catch (error) {
        console.error("Could not delete the recording", error);
        setNotice(t(uiLang, "card.deleteAudioFail"));
      }
      onAudioRemoved(lesson.id);
      clearAudioRemoved();
      audioRemoveTimer.current = null;
    }, 5000);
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
  const started = lesson.completed || lesson.currentIndex > 0;
  const percent = lesson.pairs.length ? ((lesson.completed ? lesson.pairs.length : lesson.currentIndex) / lesson.pairs.length) * 100 : 0;
  const status = lesson.completed
    ? t(uiLang, "card.completed")
    : started
      ? tx(uiLang, "card.atSentenceOf", { n: lesson.currentIndex + 1, total: lesson.pairs.length })
      : t(uiLang, "card.notStarted");
  // Source is read from what the lesson already records: the sample flag, a stored recording, or a feed import.
  const sourceLabel = lesson.sample
    ? t(uiLang, "card.sourceSample")
    : hasAudio
      ? t(uiLang, "card.sourceRecording")
      : lesson.source
        ? t(uiLang, "card.sourceFeed")
        : t(uiLang, "card.sourceText");

  async function duplicate() {
    const dup = duplicateLesson(lesson, store.lessons.map((item) => item.title));
    let textOnly = false; let copied = false;
    try {
      const audio = await getAudio(lesson.id);
      if (audio) {
        if ((await totalAudioBytes()) + audio.blob.size <= MAX_TOTAL_BYTES) { await saveAudio({ lessonId: dup.id, blob: audio.blob, durationMs: audio.durationMs, createdAt: audio.createdAt }); copied = true; }
        else textOnly = true;
      }
    } catch { textOnly = true; }
    setStore((cur) => ({ version: 1, lessons: [...cur.lessons, dup] })); if (copied) onAudioAdded(dup.id);
    setNotice(textOnly ? tx(uiLang, "card.duplicateTextOnly", { title: dup.title }) : tx(uiLang, "card.duplicateDone", { title: dup.title }));
  }
  async function exportLesson(withRecording: boolean) {
    try {
      const { blob, filename } = await buildLessonExport(lesson, withRecording);
      const url = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = url; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
      setNotice(tx(uiLang, "card.exportDone", { title: lesson.title }));
    } catch (error) { console.error("Could not export lesson", error); setNotice(t(uiLang, "card.prefetchFail")); }
  }

  async function copyShareLink() {
    const link = makeShareLink(window.location.origin, lesson);
    if (!link) {
      setNotice(t(uiLang, "share.cannotShare"));
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setNotice(t(uiLang, "share.copied"));
      window.setTimeout(() => setCopied(false), 1500);
    } catch (error) {
      console.error("Could not copy share link", error);
      setNotice(t(uiLang, "share.cannotShare"));
    }
  }

  function resetProgress() {
    if (!window.confirm(t(uiLang, "card.resetConfirm"))) return;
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
      // ADR 0074: editing english drops the recorded clip; vietnamese keeps it.
      pairs: item.pairs.map((pair) => (pair.id === pairId ? editPairText(pair, field, value) : pair)),
    }));
  }

  function handleContextMenu(event: React.MouseEvent) {
    const target = event.target as HTMLElement;
    if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT") return;
    const tagChip = target.closest(".lib-tag");
    if (tagChip) {
      const filterBtn = tagChip.querySelector(".tag-filter-btn");
      setTagScopeMenu(filterBtn ? filterBtn.textContent?.trim() ?? null : null);
      setMenuAnchor(null);
      setMenuOpen(true);
      return;
    }
    const x = Math.max(0, event.clientX);
    const menuHeight = 300;
    const spaceBelow = window.innerHeight - event.clientY - 12;
    const spaceAbove = event.clientY - 12;
    let y: number;
    if (spaceBelow >= menuHeight) {
      y = event.clientY;
    } else if (spaceAbove >= menuHeight) {
      y = event.clientY - menuHeight;
    } else {
      y = Math.max(0, event.clientY);
    }
    setMenuAnchor({ x, y });
    event.preventDefault();
    setMenuOpen(true);
  }

  function handleMenuButtonClick(event: React.MouseEvent) {
    const btn = event.currentTarget as HTMLElement;
    const rect = btn.getBoundingClientRect();
    setButtonRect({ x: rect.left, y: 0, top: 0 });
    setTagScopeMenu(null);
    setMenuOpen(true);
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "F10" && event.shiftKey) {
      event.preventDefault();
      setMenuAnchor(null);
      setTagScopeMenu(null);
      setMenuOpen(true);
    }
  }

  return (
    <article className="card lib-card" data-testid={`lesson-${lesson.title}`} ref={menuRef} onContextMenu={handleContextMenu} onKeyDown={handleKeyDown} onClick={(event) => {
      // Whole-card tap plays (ADR: card-tap-to-play); nested controls keep their own actions.
      if (renaming || editing || menuOpen) return;
      const target = event.target as HTMLElement;
      if (target.closest("button, input, a, select, textarea, .lib-menu, .lib-editing, .lib-tags")) return;
      if (active) stopPlayback();
      else if (lesson.pairs.length) play();
    }}>
      <div className="lib-card-row">
        <div className="lib-tile" title={sourceLabel}><Icon name={hasAudio ? "mic" : "text"} size={20} /><span className="lib-tile-label">{hasAudio ? t(uiLang, "card.sourceRecording") : t(uiLang, "card.sourceText")}</span></div>
        <div className="lib-card-main">
          <div className="lib-title-row">
            {renaming ? (
              <input autoFocus className="title-input lib-title" aria-label={t(uiLang, "card.lessonName")} value={lesson.title}
                onChange={(event) => patchLesson(lesson.id, (item) => ({ ...item, title: event.target.value }))}
                onKeyDown={(event) => { if (event.key === "Enter" || event.key === "Escape") setRenaming(false); }}
                onBlur={() => setRenaming(false)} />
            ) : (
              <button type="button" className="lib-title lib-title-btn" disabled={!lesson.pairs.length} onClick={(event) => { event.stopPropagation(); if (active) stopPlayback(); else play(); }}>{lesson.title}</button>
            )}
            <div className="lib-title-actions">
              {active
                ? <button type="button" className="lib-play started" onClick={stopPlayback}>{t(uiLang, "card.playingNow")}</button>
                : <button type="button" className={started ? "lib-play started" : "lib-play"} disabled={!lesson.pairs.length} onClick={play}><Icon name="play" size={20} />{lesson.completed ? t(uiLang, "card.playAgain") : started ? t(uiLang, "card.resume") : t(uiLang, "card.playShort")}</button>}
              {downloaded && lesson.pairs.length > 0
                ? <button type="button" className="lib-download is-downloaded lib-download-icon" data-testid="card-download-btn" disabled aria-label={t(uiLang, "card.downloadedBadge")} title={t(uiLang, "card.downloadedBadge")}><Icon name="download" size={20} /></button>
                : canPrefetch && lesson.pairs.length > 0 && (prefetchProgress
                  ? <button type="button" className="lib-download" data-testid="card-download-btn" disabled aria-live="polite"><Icon name="download" size={20} />{tx(uiLang, "card.prefetching", { progress: prefetchProgress })}</button>
                  : <button type="button" className="lib-download" data-testid="card-download-btn" onClick={(event) => { event.stopPropagation(); void prefetchVoice(); }}><Icon name="download" size={20} />{t(uiLang, "card.downloadBtn")}</button>)}
              <button ref={menuButtonRef} type="button" className="lib-dots" aria-label={t(uiLang, "card.menuLabel")} aria-haspopup="true" aria-expanded={menuOpen} onClick={handleMenuButtonClick}><Icon name="dots" size={24} /></button>
            </div>
          </div>
          <p className="lib-meta">
            <span>{sourceLabel}</span>
            <span aria-hidden="true">·</span>
            <span>{tx(uiLang, "card.sentences", { count: lesson.pairs.length })}</span>
            <span aria-hidden="true">·</span>
            <span className={started ? "lib-meta-status" : undefined}>{status}</span>
            {lesson.sample && <span className="source-badge sample" data-testid="sample-badge">{t(uiLang, "card.sampleBadge")}</span>}
          </p>
          {lesson.sample && <p className="lib-sample-guide" data-testid="sample-guide">{t(uiLang, "card.sampleGuide")}</p>}
          {started && (
            <div className="lib-progress" aria-hidden="true"><span style={{ width: `${percent}%` }} /></div>
          )}
          <div className="lib-tags">
            {tags.map((tag) => (
              <span className="lib-tag" key={tag}><button type="button" className="tag-filter-btn" onClick={() => onFilterTag(tag)}>{tag}</button><button type="button" className="lib-tag-remove" aria-label={tx(uiLang, "card.removeTag", { tag })} onClick={() => removeTag(tag)}><Icon name="close" size={20} /></button></span>
            ))}
            {tagOpen ? (
              <span className="lib-tag-form">
                <input
                  autoFocus
                  aria-label={t(uiLang, "card.newTagLabel")}
                  className="lib-tag-input"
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
                <button type="button" className="lib-tag-ok" onPointerDown={(event) => { event.preventDefault(); addTag(); }}>OK</button>
              </span>
            ) : tags.length > 0 ? (
              <button type="button" className="lib-add-tag" onClick={() => setTagOpen(true)}>{t(uiLang, "card.addTag")}</button>
            ) : null}
          </div>
        </div>
      </div>
      <LessonVisualPreview lesson={lesson} />
      {menuOpen && (
        <>
          <div
            ref={menuPanelRef}
            className={`lib-menu ${menuAnchor ? "overflow-menu-anchored" : ""}`}
            data-testid="lesson-menu"
            style={{
                left: menuAnchor?.x,
                top: menuAnchor?.y,
                maxWidth: menuAnchor ? `${window.innerWidth - menuAnchor.x - 12}px` : undefined,
                maxHeight: menuAnchor ? `${window.innerHeight - menuAnchor.y - 12}px` : undefined,
            }}
          >
            <div className="lib-menu-scroll" data-testid="lesson-menu-scroll">
              {tagScopeMenu ? (
                <>
                  <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); onFilterTag(tagScopeMenu); }}>{t(uiLang, "card.filterTagThis")}</button>
                  <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); setTagOpen(true); }}>{t(uiLang, "card.manageTags")}</button>
                </>
              ) : (
                <>
                  <div className="lib-menu-group">
                    <span className="lib-menu-heading">{t(uiLang, "card.groupLearn")}</span>
                    <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); openLesson(lesson); }}>{t(uiLang, "card.openPlayer")}</button>
                    {hasAudio && (sourcePlaying
                      ? <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); stopSource(); }}>{t(uiLang, "card.stopOriginal")}</button>
                      : <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); void playSource(); }}>{t(uiLang, "card.listenOriginal")}</button>)}
                    {canPrefetch && <button type="button" className="lib-menu-item" data-testid="lesson-menu-download" disabled={Boolean(prefetchProgress) || downloaded} onClick={() => { closeMenu(); void prefetchVoice(); }}>{prefetchProgress ? tx(uiLang, "card.prefetching", { progress: prefetchProgress }) : downloaded ? t(uiLang, "card.downloadedBtn") : t(uiLang, "card.downloadBtn")}</button>}
                  </div>
                  <div className="lib-menu-group">
                    <span className="lib-menu-heading">{t(uiLang, "card.groupEdit")}</span>
                    <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); setRenaming(true); }}>{t(uiLang, "card.rename")}</button>
                    <button type="button" className="lib-menu-item" aria-expanded={editing} onClick={() => { closeMenu(); setEditing((value) => !value); }}>{editing ? t(uiLang, "card.done") : t(uiLang, "card.edit")}</button>
                    <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); void duplicate(); }}>{t(uiLang, "card.duplicate")}</button>
                    {started && !active && <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); resetProgress(); }}>{t(uiLang, "card.resetProgress")}</button>}
                    {tags.length === 0 && <button type="button" className="lib-menu-item" data-testid="lesson-menu-add-tag" onClick={() => { closeMenu(); setTagOpen(true); }}>{t(uiLang, "card.addTag")}</button>}
                  </div>
                  <div className="lib-menu-group">
                    <span className="lib-menu-heading">{t(uiLang, "card.groupShare")}</span>
                    <button type="button" className="lib-menu-item" aria-expanded={exportOpen} aria-haspopup="true" onClick={() => setExportOpen((value) => !value)}>{t(uiLang, "card.exportLesson")}</button>
                    {exportOpen && (
                      <span className="lib-export-sheet" role="group" aria-label={t(uiLang, "card.exportFormat")}>
                        <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); void exportLesson(false); }}>{t(uiLang, "card.exportJson")}</button>
                        <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); void exportLesson(true); }}>{t(uiLang, "card.exportZip")}</button>
                      </span>
                    )}
                    <button type="button" className="lib-menu-item" data-testid="share-link-copy" onClick={() => { void copyShareLink(); }}>{copied ? t(uiLang, "share.copy") + " ✓" : t(uiLang, "share.link")}</button>
                    <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); void playLesson(lesson, 0); }}>{t(uiLang, "card.repeatLesson")}</button>
                  </div>
                  <div className="lib-menu-group lib-menu-danger">
                    <span className="lib-menu-heading">{t(uiLang, "card.groupDanger")}</span>
                    {hasAudio && <button type="button" className="lib-menu-item danger" onClick={() => { closeMenu(); void removeAudio(); }}>{t(uiLang, "card.deleteAudio")}</button>}
                    {removedAudio?.lessonId === lesson.id && <button type="button" className="lib-menu-item" onClick={() => { closeMenu(); undoRemoveAudio(); }}>{t(uiLang, "card.undoAudio")}</button>}
                    {lesson.sample && <button type="button" className="lib-menu-item danger" data-testid="sample-remove" onClick={() => { closeMenu(); setConfirmDelete("lesson"); }}>{t(uiLang, "card.removeSample")}</button>}
                    <button type="button" className="lib-menu-item danger" onClick={() => { closeMenu(); setConfirmDelete("lesson"); }}>{t(uiLang, "card.deleteLesson")}</button>
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}

      {confirmDelete && (
        <div className="modal-backdrop lib-delete-backdrop" onClick={(event) => { if (event.target === event.currentTarget) setConfirmDelete(null); }}>
        <div ref={deleteDialogRef as Ref<HTMLDivElement>} className="lib-delete-confirm modal" role="dialog" aria-modal="true" aria-labelledby="lib-delete-confirm-title" aria-describedby="lib-delete-confirm-desc" data-testid="delete-confirm">
          <h3 id="lib-delete-confirm-title">{confirmDelete === "lesson" ? t(uiLang, "card.deleteLesson") : t(uiLang, "card.deleteAudio")}</h3>
          <p id="lib-delete-confirm-desc">{confirmDelete === "lesson" ? tx(uiLang, "card.deleteLessonConfirm", { title: lesson.title }) : tx(uiLang, "card.deleteAudioConfirm", { title: lesson.title })}</p>
          <div className="lib-delete-confirm-actions">
            <button ref={deleteCancelRef} type="button" className="btn" onClick={() => setConfirmDelete(null)}>{t(uiLang, "card.cancelDelete")}</button>
            <button type="button" className="btn danger lib-delete-confirm-yes" onClick={() => { const kind = confirmDelete; setConfirmDelete(null); if (kind === "lesson") deleteLesson(lesson); else void removeAudio(); }}>{confirmDelete === "lesson" ? t(uiLang, "card.deleteLesson") : t(uiLang, "card.deleteAudio")}</button>
          </div>
        </div>
        </div>
      )}

      {editing && (
        <div className="lib-editing">
          {lesson.pairs.map((pair, index) => (
            <div className="pair-row" key={pair.id}>
              <span className="pair-index">{index + 1}</span>
              <div className="pair-fields">
                <textarea className="pair-text" rows={1} aria-label={tx(uiLang, "card.editPractice", { n: index + 1 })} value={pair.english} ref={autosize} onChange={(event) => { autosize(event.target); editPair(pair.id, "english", event.target.value); }} onFocus={(event) => event.currentTarget.scrollIntoView({ block: "nearest" })} />
                <textarea className="pair-text" rows={1} aria-label={tx(uiLang, "card.editMeaning", { n: index + 1 })} value={pair.vietnamese} ref={autosize} onChange={(event) => { autosize(event.target); editPair(pair.id, "vietnamese", event.target.value); }} onFocus={(event) => event.currentTarget.scrollIntoView({ block: "nearest" })} />
              </div>
              <div className="pair-tools">
                {hasAudio && pair.clip && <button onClick={() => void playSource(pair.clip)} aria-label={tx(uiLang, "card.listenClip", { n: index + 1 })} title={tx(uiLang, "card.listenClip", { n: index + 1 })}><Icon name="headphones" size={20} /></button>}
                <button onClick={() => playOne(lesson, index)} disabled={!pair.english.trim()} aria-label={tx(uiLang, "card.practiceOne", { n: index + 1 })}><Icon name="play" size={20} /></button>
                <button onClick={() => movePair(index, -1)} disabled={index === 0} aria-label={t(uiLang, "card.moveUp")}><Icon name="up" size={20} /></button>
                <button onClick={() => movePair(index, 1)} disabled={index === lesson.pairs.length - 1} aria-label={t(uiLang, "card.moveDown")}><Icon name="down" size={20} /></button>
                <button onClick={() => removePair(lesson.id, pair.id)} aria-label={t(uiLang, "card.deleteSentence")}><Icon name="trash" size={20} /></button>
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

function haystackFor(lesson: Lesson): string {
  return normalizeForSearch([
    lesson.title,
    ...(lesson.tags ?? []),
    ...lesson.pairs.flatMap((pair) => [pair.english, pair.vietnamese]),
  ].join(" "));
}

const PAGE_SIZE = 30;
const SEARCH_DEBOUNCE_MS = 180;

export default function LibraryPage() {
  const { store, hydrated, playing, playDifficult, playOne, stopPlayback, patchLesson, uiLang } = useLessons();
  const [vaultOn, setVaultOn] = useState(false);
  const [vaultKeySel, setVaultKeySel] = useState("all");
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [completedOnly, setCompletedOnly] = useState(false);
  const [difficultOnly, setDifficultOnly] = useState(false);
  const [downloadedOnly, setDownloadedOnly] = useState(false);
  const [renderBatch, setRenderBatch] = useState({ key: "", count: PAGE_SIZE });
  const [difficultBatch, setDifficultBatch] = useState({ key: "", count: PAGE_SIZE });

  useEffect(() => {
    const timer = setTimeout(() => startTransition(() => setDebouncedQuery(query)), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query]);
  const [audioIds, setAudioIds] = useState<ReadonlySet<string>>(new Set());
  const [downloadedIds, setDownloadedIds] = useState<ReadonlySet<string>>(new Set());
  const refreshDownloaded = useCallback(async () => {
    try {
      const clips = await listClips();
      const saved = new Set<string>();
      if (linkedDevice()) {
        for (const lesson of store.lessons) {
          const pl = lessonLangPair(lesson);
          const complete = await Promise.all(lesson.pairs.flatMap(pair => [
            hasLmtClip(pair.english, pl.practice), hasLmtClip(pair.vietnamese, pl.meaning),
          ]));
          if (complete.length && complete.every(Boolean)) saved.add(lesson.id);
        }
      }
      setDownloadedIds(new Set(store.lessons.filter((lesson) => linkedDevice() ? saved.has(lesson.id) : allTextsStored(lesson.pairs.map((pair) => pair.english), clips)).map((lesson) => lesson.id)));
    } catch (error) { console.error("Could not check downloaded lessons", error); }
  }, [store.lessons]);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- downloaded state comes from IndexedDB on mount
  useEffect(() => { void refreshDownloaded(); }, [refreshDownloaded]);
  const [sourceFilter, setSourceFilter] = useState<LibrarySourceFilter>("all");
  const [sortKey, setSortKey] = useState<LibrarySortKey>("saved");
  const filterKey = `${debouncedQuery}|${completedOnly}|${difficultOnly}|${downloadedOnly}|${sourceFilter}|${vaultKeySel}|${sortKey}`;
  const renderLimit = renderBatch.key === filterKey ? renderBatch.count : PAGE_SIZE;
  const difficultLimit = difficultBatch.key === filterKey ? difficultBatch.count : PAGE_SIZE;

  useEffect(() => {
    const read = () => {
      setVaultOn(readVaultPrefs().enabled);
      setVaultKeySel(readVaultSelected());
    };
    read();
    window.addEventListener(VAULTS_EVENT, read);
    return () => window.removeEventListener(VAULTS_EVENT, read);
  }, []);

  // ADR 0083: restore the remembered filter/sort choices (same prefs pattern as
  // Lịch ôn, ADR 0079); absent prefs keep the historical defaults.
  useEffect(() => {
    const read = () => {
      const prefs = readLibraryPrefs();
      setQuery(prefs.query);
      setSourceFilter(prefs.sourceFilter);
      setCompletedOnly(prefs.completedOnly);
      setDownloadedOnly(prefs.downloadedOnly);
      setDifficultOnly(prefs.difficultOnly);
      setSortKey(prefs.sortKey);
    };
    read();
    window.addEventListener(LIBRARY_PREFS_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(LIBRARY_PREFS_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);

  function persistPrefs(patch: Partial<LibraryPrefs>) {
    writeLibraryPrefs(patch);
  }

  useEffect(() => {
    let alive = true;
    listAudio().then((items) => {
      if (alive) setAudioIds(new Set(items.map((item) => item.lessonId)));
    }).catch((error: unknown) => console.error("Could not list the recordings", error));
    return () => {
      alive = false;
    };
  }, []);

  const haystacks = useMemo(() => new Map(store.lessons.map((lesson) => [lesson.id, haystackFor(lesson)])), [store.lessons]);
  const pairs = useMemo(() => vaultPairsOf(store.lessons), [store.lessons]);
  const searching = debouncedQuery.trim().length > 0;
  const queryTokens = useMemo(() => normalizeForSearch(debouncedQuery).split(/\s+/).filter(Boolean), [debouncedQuery]);
  const inVault = (lesson: Lesson) => !vaultOn || vaultKeySel === "all" || pairKey(lessonLangPair(lesson)) === vaultKeySel;
  const inSourceFilter = (lesson: Lesson) =>
    sourceFilter === "all" ||
    (sourceFilter === "recording" ? audioIds.has(lesson.id) : lesson.currentIndex > 0 && !lesson.completed);
  // Facet counts (ADR 0054): each pill counts lessons passing every OTHER active
  // filter, before its own filter applies — so a pill always answers
  // "how many would I get if I switched this on?" and never collapses to 0
  // just because it is already on.
  // ADR 0159: search text is NOT part of the facet base. A no-match search
  // used to collapse every pill to "0 bài" (e.g. "Tất cả 0 bài" while the
  // library really holds lessons), reading as if the lessons had vanished.
  // Pill counts now stay relative to the whole library; the subtitle +
  // filter notice carry the "showing X of total Y" result count instead.
  const facetBase = (lesson: Lesson) => inVault(lesson);
  const completedCount = store.lessons.filter((lesson) => facetBase(lesson) && inSourceFilter(lesson) && (!difficultOnly || lesson.pairs.some((pair) => pair.difficult)) && (!downloadedOnly || downloadedIds.has(lesson.id)) && lesson.completed).length;
  const difficultCount = store.lessons.filter((lesson) => facetBase(lesson) && inSourceFilter(lesson) && (!completedOnly || lesson.completed) && (!downloadedOnly || downloadedIds.has(lesson.id)) && lesson.pairs.some((pair) => pair.difficult)).length;
  const downloadedCount = store.lessons.filter((lesson) => facetBase(lesson) && inSourceFilter(lesson) && (!completedOnly || lesson.completed) && (!difficultOnly || lesson.pairs.some((pair) => pair.difficult)) && downloadedIds.has(lesson.id)).length;
  // ADR 0110: hide an OFF toggle pill at facet count 0; never hide an ON pill.
  const togglePills = ([
    { on: completedOnly, set: setCompletedOnly, key: "completedOnly", label: "library.filterCompleted", countKey: "library.filterCompletedCount", testid: "count-completed", count: completedCount },
    { on: downloadedOnly, set: setDownloadedOnly, key: "downloadedOnly", label: "library.filterDownloaded", countKey: "library.filterDownloadedCount", testid: "count-downloaded", count: downloadedCount },
    { on: difficultOnly, set: setDifficultOnly, key: "difficultOnly", label: "library.filterHasDifficult", countKey: "library.filterDifficultCount", testid: "count-difficult", count: difficultCount },
  ] as const).filter((p) => p.on || p.count > 0);
  // Vault pills follow the same facet rule (ADR 0054/0068): count lessons
  // passing every OTHER active filter (search, source, completed, difficult),
  // before the vault filter itself applies.
  const vaultCount = (key: string) => store.lessons.filter((lesson) =>
    inSourceFilter(lesson) &&
    (!completedOnly || lesson.completed) &&
    (!downloadedOnly || downloadedIds.has(lesson.id)) &&
    (!difficultOnly || lesson.pairs.some((pair) => pair.difficult)) &&
    (key === "all" || pairKey(lessonLangPair(lesson)) === key)).length;
  const sourceCount = (value: typeof sourceFilter) => store.lessons.filter((lesson) =>
    facetBase(lesson) &&
    (!completedOnly || lesson.completed) &&
    (!downloadedOnly || downloadedIds.has(lesson.id)) &&
    (!difficultOnly || lesson.pairs.some((pair) => pair.difficult)) &&
    (value === "all" || (value === "recording" ? audioIds.has(lesson.id) : lesson.currentIndex > 0 && !lesson.completed))).length;
  const filtered = store.lessons.filter((lesson) => inVault(lesson) && inSourceFilter(lesson) && (!completedOnly || lesson.completed) && (!downloadedOnly || downloadedIds.has(lesson.id)) && (!difficultOnly || lesson.pairs.some((pair) => pair.difficult)) && (!searching || queryTokens.every((token) => haystacks.get(lesson.id)?.includes(token))));
  const visible = sortKey === "saved"
    ? filtered
    : [...filtered].sort((a, b) => sortKey === "title"
      ? a.title.trim().localeCompare(b.title.trim(), uiLang)
      : (Date.parse(a.createdAt) - Date.parse(b.createdAt)) * (sortKey === "newest" ? -1 : 1));
  const difficult = useMemo(
    () => (searching
      ? []
      : store.lessons.flatMap((lesson) => lesson.pairs.filter((pair) => pair.difficult).map((pair) => ({ lesson, pair }))).filter(({ lesson }) => inVault(lesson) && inSourceFilter(lesson) && (!completedOnly || lesson.completed) && (!downloadedOnly || downloadedIds.has(lesson.id)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inVault and inSourceFilter read page state
    [store.lessons, searching, vaultOn, vaultKeySel, sourceFilter, audioIds, completedOnly, downloadedOnly, downloadedIds],
  );

  // localStorage is client-only: read it after mount so the first client
  // render matches SSR (null) instead of flashing/mismatching the hint.
  const [difficultExplainSeen, setDifficultExplainSeen] = useState<boolean | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage is only known on the client
    setDifficultExplainSeen(window.localStorage.getItem("kwankii.difficultHintSeen") === "1");
  }, []);
  useEffect(() => {
    if (difficult.length > 0 && difficultExplainSeen === false) {
      try { window.localStorage.setItem("kwankii.difficultHintSeen", "1"); } catch { /* the line simply shows again next time */ }
    }
  }, [difficult.length, difficultExplainSeen]);

  /** Clicking a tag chip searches that tag; clicking the active tag clears the search again. */
  function filterTag(tag: string) {
    const next = query.trim() === tag ? "" : tag;
    setQuery(next);
    persistPrefs({ query: next });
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
    setCompletedOnly(false);
    setDownloadedOnly(false);
    setDifficultOnly(false);
    setSourceFilter("all");
    setSortKey(LIBRARY_PREFS_DEFAULTS.sortKey);
    // ADR 0086: drop the remembered prefs key itself, not just reset fields.
    clearLibraryPrefs();
    chooseVault("all");
  }

  // ADR 0086: any non-default narrowing filter (search, source, vault,
  // completed, downloaded, difficult) hides lessons — say so above the
  // list. Sort alone hides nothing, so it never triggers the notice.
  const hasActiveFilter =
    query.trim().length > 0 ||
    sourceFilter !== LIBRARY_PREFS_DEFAULTS.sourceFilter ||
    completedOnly !== LIBRARY_PREFS_DEFAULTS.completedOnly ||
    downloadedOnly !== LIBRARY_PREFS_DEFAULTS.downloadedOnly ||
    difficultOnly !== LIBRARY_PREFS_DEFAULTS.difficultOnly ||
    (vaultOn && vaultKeySel !== "all");

  // ADR 0089: name the active filters (existing pill labels, lowercased)
  // instead of the generic PR #130 wording, so a returning user sees WHICH
  // toggle hid the rest. Joined with ", " when several are on.
  const activeFilterNames: string[] = [];
  if (query.trim().length > 0) activeFilterNames.push(tx(uiLang, "library.filterSearchName", { query: query.trim() }));
  if (vaultOn && vaultKeySel !== "all") {
    const pair = pairs.find((item) => pairKey(item) === vaultKeySel);
    if (pair) activeFilterNames.push(pairLabel(pair).toLocaleLowerCase(uiLang === "vi" ? "vi" : "en"));
  }
  if (sourceFilter === "recording") activeFilterNames.push(t(uiLang, "library.filterRecording").toLocaleLowerCase(uiLang === "vi" ? "vi" : "en"));
  if (sourceFilter === "in-progress") activeFilterNames.push(t(uiLang, "library.filterInProgress").toLocaleLowerCase(uiLang === "vi" ? "vi" : "en"));
  if (completedOnly) activeFilterNames.push(t(uiLang, "library.filterCompleted").toLocaleLowerCase(uiLang === "vi" ? "vi" : "en"));
  if (downloadedOnly) activeFilterNames.push(t(uiLang, "library.filterDownloaded").toLocaleLowerCase(uiLang === "vi" ? "vi" : "en"));
  if (difficultOnly) activeFilterNames.push(t(uiLang, "library.filterHasDifficult").toLocaleLowerCase(uiLang === "vi" ? "vi" : "en"));

  return (
    <div className="library-page">
      <header className="lib-header">
        <div>
          <h1 className="lib-title-page">{t(uiLang, "library.title")}</h1>
          <p className="lib-subtitle" data-testid="library-count-summary">{hasActiveFilter ? tx(uiLang, "library.showingCount", { shown: visible.length, total: store.lessons.length }) : tx(uiLang, "library.subtitleCount", { count: visible.length })}</p>
        </div>
      </header>

      {store.lessons.length > 0 && (
        <>
          <div className="lib-search-wrap">
            <span className="lib-search-icon"><Icon name="search" size={20} /></span>
            <input
              aria-label={t(uiLang, "library.searchLabel")}
              className={query ? "lib-search has-text" : "lib-search"}
              value={query}
              onChange={(event) => { setQuery(event.target.value); persistPrefs({ query: event.target.value }); }}
              placeholder={t(uiLang, "library.searchPlaceholder")}
            />
            {query && (
              <button type="button" className="lib-search-clear" data-testid="library-search-clear" aria-label={t(uiLang, "library.clearSearch")} onClick={() => { setQuery(""); persistPrefs({ query: "" }); }}><Icon name="close" size={20} /></button>
            )}
          </div>
          <div className="lib-filter-row">
            {vaultOn && pairs.length > 0 && (
              <div className="lib-pills" role="radiogroup" aria-label={t(uiLang, "library.allVaults")}>
                <button type="button" role="radio" aria-checked={vaultKeySel === "all"} className="lib-pill" onClick={() => chooseVault("all")}>{t(uiLang, "library.allVaults")}<span className="lib-pill-count" data-testid="count-vault-all">{tx(uiLang, "library.sourceCount", { count: vaultCount("all") })}</span></button>
                {pairs.filter((pair) => vaultCount(pairKey(pair)) > 0 || vaultKeySel === pairKey(pair)).map((pair) => (
                  <button key={pairKey(pair)} type="button" role="radio" aria-checked={vaultKeySel === pairKey(pair)} className={vaultCount(pairKey(pair)) === 0 && vaultKeySel !== pairKey(pair) ? "lib-pill is-empty" : "lib-pill"} title={vaultCount(pairKey(pair)) === 0 ? t(uiLang, "library.noLessonsInFilter") : undefined} onClick={() => chooseVault(pairKey(pair))}>{pairLabel(pair)}<span className="lib-pill-count" data-testid={`count-vault-${pairKey(pair)}`}>{tx(uiLang, "library.sourceCount", { count: vaultCount(pairKey(pair)) })}</span></button>
                ))}
              </div>
            )}
            <div className="lib-pills" role="radiogroup" aria-label={t(uiLang, "library.sourceFilterLabel")}>
              <button type="button" role="radio" aria-label={t(uiLang, "library.filterAllAria")} aria-checked={sourceFilter === "all"} className="lib-pill" onClick={() => { setSourceFilter("all"); persistPrefs({ sourceFilter: "all" }); }}>{t(uiLang, "library.filterAll")}<span className="lib-pill-count" data-testid="count-source-all">{tx(uiLang, "library.sourceCount", { count: sourceCount("all") })}</span></button>
              {(sourceCount("recording") > 0 || sourceFilter === "recording") && <button type="button" role="radio" aria-checked={sourceFilter === "recording"} className="lib-pill" onClick={() => { setSourceFilter("recording"); persistPrefs({ sourceFilter: "recording" }); }}>{t(uiLang, "library.filterRecording")}<span className="lib-pill-count" data-testid="count-source-recording">{tx(uiLang, "library.sourceCount", { count: sourceCount("recording") })}</span></button>}
              {(sourceCount("in-progress") > 0 || sourceFilter === "in-progress") && <button type="button" role="radio" aria-checked={sourceFilter === "in-progress"} className="lib-pill" onClick={() => { setSourceFilter("in-progress"); persistPrefs({ sourceFilter: "in-progress" }); }}>{t(uiLang, "library.filterInProgress")}<span className="lib-pill-count" data-testid="count-source-in-progress">{tx(uiLang, "library.sourceCount", { count: sourceCount("in-progress") })}</span></button>}
            </div>
            {togglePills.length > 0 && (
            <div className="lib-pills" role="group" aria-label={t(uiLang, "library.extraFiltersLabel")}>
              {togglePills.map((p) => <button key={p.key} type="button" aria-pressed={p.on} className="lib-pill" onClick={() => { const next = !p.on; p.set(next); persistPrefs({ [p.key]: next }); }}>{t(uiLang, p.label)}<span className="lib-pill-count" data-testid={p.testid}>{tx(uiLang, p.countKey, { count: p.count })}</span></button>)}
            </div>
            )}
            <label className="lib-sort-wrap">
              <span className="lib-sort-label">{t(uiLang, "library.sortLabel")}</span>
              <select className="lib-sort" aria-label={t(uiLang, "library.sortLabel")} value={sortKey} onChange={(event) => { const next = event.target.value as LibrarySortKey; setSortKey(next); persistPrefs({ sortKey: next }); }}>
                <option value="saved">{t(uiLang, "library.sortSaved")}</option>
                <option value="newest">{t(uiLang, "library.sortNewest")}</option>
                <option value="oldest">{t(uiLang, "library.sortOldest")}</option>
                <option value="title">{t(uiLang, "library.sortTitle")}</option>
              </select>
              <span className="lib-sort-chevron" aria-hidden="true"><Icon name="down" size={20} /></span>
            </label>
          </div>
        </>
      )}

      {store.lessons.length > 0 && hasActiveFilter && visible.length > 0 && (
        <p className="lib-filter-notice" data-testid="library-filter-notice" role="status">
          <span>{activeFilterNames.length > 0 ? tx(uiLang, "library.filterNoticeNamed", { names: activeFilterNames.join(", ") }) : t(uiLang, "library.filterNotice")}</span>
          <button type="button" className="lib-clear" onClick={clearFilters}>{t(uiLang, "library.showAll")}</button>
        </p>
      )}

      <section className="lib-list">
        {!hydrated
          ? (
            <div data-testid="library-skeleton" className="lib-skeletons" aria-busy="true">
              <div className="card lib-card skeleton-card" aria-hidden="true"><span className="skeleton-block skeleton-cover" /><span className="skeleton-lines"><span className="skeleton-block skeleton-line skeleton-line-title" /><span className="skeleton-block skeleton-line skeleton-line-sub" /></span></div>
              <div className="card lib-card skeleton-card" aria-hidden="true"><span className="skeleton-block skeleton-cover" /><span className="skeleton-lines"><span className="skeleton-block skeleton-line skeleton-line-title" /><span className="skeleton-block skeleton-line skeleton-line-sub" /></span></div>
            </div>
          )
          : store.lessons.length === 0
          ? <div className="card lib-card lib-empty"><BrandMark size={56} /><p>{t(uiLang, "library.empty")}</p></div>
          : visible.length === 0
            ? (
              <div className="card lib-card lib-empty">
                <p>{t(uiLang, "library.noResults")}</p>
                <button type="button" className="lib-clear" onClick={clearFilters}>{t(uiLang, "library.clearFilters")}</button>
              </div>
            )
            : (<>{visible.slice(0, renderLimit).map((lesson) => <LessonCard key={lesson.id} lesson={lesson} hasAudio={audioIds.has(lesson.id)} downloaded={downloadedIds.has(lesson.id)} onFilterTag={filterTag} onAudioRemoved={audioRemoved} onAudioAdded={(id) => setAudioIds((cur) => new Set(cur).add(id))} onPrefetchDone={() => void refreshDownloaded()} />)}
              {visible.length > renderLimit && (
                <button type="button" className="lib-show-more" data-testid="library-show-more" onClick={() => startTransition(() => setRenderBatch({ key: filterKey, count: renderLimit + PAGE_SIZE }))}>{t(uiLang, "library.showMore")}</button>
              )}</>)}
      </section>

      {difficult.length > 0 && (
        <>
          <div className="section-head">
            <h2>{t(uiLang, "library.difficult")} · <span className="muted">{tx(uiLang, "library.difficultCount", { count: difficult.length })}</span></h2>
            {playing?.kind === "difficult"
              ? <button type="button" className="btn" onClick={stopPlayback}>{t(uiLang, "library.stop")}</button>
              : <button type="button" className="btn" onClick={playDifficult}>{t(uiLang, "library.playDifficult")}</button>}
          </div>
          {difficultExplainSeen === false && <p className="hint difficult-hint" data-testid="difficult-explain">{t(uiLang, "library.difficultExplain")}</p>}
          {difficult.slice(0, difficultLimit).map(({ lesson, pair }) => {
            const pairIndex = lesson.pairs.findIndex((value) => value.id === pair.id);
            return (
              <div className="hard-item" key={pair.id}>
                <button type="button" className="btn" aria-label={tx(uiLang, "library.practiceSentence", { text: pair.english })} onClick={() => playOne(lesson, pairIndex)}><Icon name="play" size={20} /></button>
                <div style={{ flex: 1 }}><strong>{pair.english}</strong><p>{pair.vietnamese.trim() || t(uiLang, "library.noTranslation")}</p><small>{lesson.title}</small></div>
                <button type="button" className="btn" onClick={() => patchLesson(lesson.id, (item) => ({ ...item, pairs: item.pairs.map((value) => (value.id === pair.id ? withGrade(value, true, Date.now()) : value)) }))}>{t(uiLang, "library.pairOk")}</button>
              </div>
            );
          })}
          {difficult.length > difficultLimit && (
            <button type="button" className="lib-show-more" data-testid="difficult-show-more" onClick={() => startTransition(() => setDifficultBatch({ key: filterKey, count: difficultLimit + PAGE_SIZE }))}>{t(uiLang, "library.showMore")}</button>
          )}
        </>
      )}
    </div>
  );
}
