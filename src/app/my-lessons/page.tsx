"use client";

import { useEffect, useMemo, useState } from "react";
import { deleteAudio, getAudio } from "@/lib/audio-store";
import { prefetchSentences, readCloudConfig } from "@/lib/speech";
import { playSourceAudio, stopSourceAudio } from "@/lib/source-audio";
import { langLabel, lessonLangPair, pairKey, withDiaryEvent, type LangPair, type Lesson } from "@/lib/lessons";
import { withDifficult } from "@/lib/review";
import { t, tx } from "@/lib/i18n";
import { readVaultPrefs, readVaultSelected, vaultPairsOf, VAULTS_EVENT, writeVaultSelected } from "@/lib/vaults";
import { useLessons } from "../providers";

function LessonCard({ lesson }: { lesson: Lesson }) {
  const { patchLesson, removePair, deleteLesson, playing, openLesson, playLesson, stopPlayback, playOne } = useLessons();
  const [editing, setEditing] = useState(false);
  const [hasAudio, setHasAudio] = useState(false);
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

  useEffect(() => {
    let alive = true;
    getAudio(lesson.id).then((stored) => {
      if (alive) setHasAudio(Boolean(stored));
    }).catch((error: unknown) => console.error("Could not read the recording", error));
    return () => {
      alive = false;
      stopSourceAudio();
    };
  }, [lesson.id]);

  async function playSource(clip?: { startMs: number; endMs: number }) {
    try {
      stopPlayback();
      setSourcePlaying(true);
      const ok = await playSourceAudio(lesson.id, clip, () => setSourcePlaying(false));
      if (!ok) {
        setHasAudio(false);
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
      setHasAudio(false);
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
          <p>{tx(uiLang, "card.sentences", { count: lesson.pairs.length })} · {status}</p>
          <div className="chips">
            {tags.map((tag) => (
              <span className="chip" key={tag}>{tag}<button type="button" style={{ border: 0, background: "none", cursor: "pointer", padding: "0 0 0 4px" }} aria-label={tx(uiLang, "card.removeTag", { tag })} onClick={() => removeTag(tag)}>×</button></span>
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
      </div>
      <div className="bar"><span style={{ width: `${percent}%` }} /></div>
      <div className="card-actions">
        {active
          ? <button className="btn primary" onClick={stopPlayback}>{t(uiLang, "card.pause")}</button>
          : <button className="btn primary" disabled={!lesson.pairs.length} onClick={play}>{lesson.completed ? t(uiLang, "card.playAgain") : lesson.currentIndex > 0 ? t(uiLang, "card.resume") : t(uiLang, "card.playAll")}</button>}
        <button className="btn" onClick={() => openLesson(lesson)}>{t(uiLang, "card.openPlayer")}</button>
        {hasAudio && (sourcePlaying
          ? <button className="btn" onClick={stopSource}>{t(uiLang, "card.stopOriginal")}</button>
          : <button className="btn" onClick={() => void playSource()}>{t(uiLang, "card.listenOriginal")}</button>)}
        {hasAudio && <button className="btn" onClick={() => void removeAudio()}>{t(uiLang, "card.deleteAudio")}</button>}
        {canPrefetch && <button className="btn" disabled={Boolean(prefetchProgress)} onClick={() => void prefetchVoice()}>{prefetchProgress ? tx(uiLang, "card.prefetching", { progress: prefetchProgress }) : t(uiLang, "card.prefetch")}</button>}
        <button className="btn" aria-expanded={editing} onClick={() => setEditing((value) => !value)}>{editing ? t(uiLang, "card.done") : t(uiLang, "card.edit")}</button>
        <button className="btn danger" onClick={() => deleteLesson(lesson)}>{t(uiLang, "card.deleteLesson")}</button>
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

  useEffect(() => {
    const read = () => {
      setVaultOn(readVaultPrefs().enabled);
      setVaultKeySel(readVaultSelected());
    };
    read();
    window.addEventListener(VAULTS_EVENT, read);
    return () => window.removeEventListener(VAULTS_EVENT, read);
  }, []);

  const pairs = useMemo(() => vaultPairsOf(store.lessons), [store.lessons]);
  const searching = query.trim().length > 0;
  const inVault = (lesson: Lesson) => !vaultOn || vaultKeySel === "all" || pairKey(lessonLangPair(lesson)) === vaultKeySel;
  const visible = store.lessons.filter((lesson) => inVault(lesson) && (!searching || matchesQuery(lesson, query)));
  const difficult = useMemo(
    () => (searching
      ? []
      : store.lessons.flatMap((lesson) => lesson.pairs.filter((pair) => pair.difficult).map((pair) => ({ lesson, pair }))).filter(({ lesson }) => inVault(lesson))),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- inVault reads vaultOn/vaultKeySel state
    [store.lessons, searching, vaultOn, vaultKeySel],
  );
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
          <input
            aria-label={t(uiLang, "library.searchLabel")}
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={t(uiLang, "library.searchPlaceholder")}
          />
          <div className="section-head"><h2>{t(uiLang, "library.lessons")} <span className="muted">{visible.length}</span></h2></div>
        </>
      )}

      {store.lessons.length === 0
        ? <div className="card empty">{t(uiLang, "library.empty")}</div>
        : visible.length === 0
          ? <div className="card empty">{t(uiLang, "library.noResults")}</div>
          : visible.map((lesson) => <LessonCard key={lesson.id} lesson={lesson} />)}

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
                <button type="button" className="btn" onClick={() => patchLesson(lesson.id, (item) => ({ ...item, pairs: item.pairs.map((value) => (value.id === pair.id ? withDiaryEvent(withDifficult(value, false), "ok", new Date().toISOString()) : value)) }))}>{t(uiLang, "library.pairOk")}</button>
              </div>
            );
          })}
        </>
      )}
    </>
  );
}
