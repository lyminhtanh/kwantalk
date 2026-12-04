"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { addImported, FeedSource, importKey, itemToLesson, newItems, readImported, readSources, SyncStatus, syncSource, writeSources } from "@/lib/feeds";
import { useLessons } from "../providers";

const MESSAGES: Record<SyncStatus, string> = {
  updated: "",
  unchanged: "",
  offline: "Đang ngoại tuyến, hiện các bài đã tải lần trước.",
  unauthorized: "Mã truy cập không còn dùng được. Hãy xin link mới rồi mở lại.",
  error: "Chưa kết nối được JP Tutor. Thử lại sau.",
};

const ago = (iso?: string) => (iso ? new Date(iso).toLocaleString("vi-VN") : "chưa lần nào");

/** Lessons from feed sources such as JP Tutor. The learner picks what to import (ADR 0012). */
export function FeedSection() {
  const { store, setStore, hydrated, setNotice } = useLessons();
  const [sources, setSources] = useState<FeedSource[]>([]);
  const [imported, setImported] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<Record<string, SyncStatus>>({});
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  const refresh = useCallback(async () => {
    const current = readSources();
    if (!current.length) return;
    setBusy(true);
    const next: FeedSource[] = [];
    const result: Record<string, SyncStatus> = {};
    for (const source of current) {
      const synced = await syncSource(source);
      next.push(synced.source);
      result[source.id] = synced.status;
    }
    writeSources(next);
    setSources(next);
    setStatus(result);
    setBusy(false);
  }, []);

  useEffect(() => {
    if (!hydrated || started.current) return;
    started.current = true;
    setSources(readSources());
    setImported(readImported());
    void refresh();
  }, [hydrated, refresh]);

  if (!sources.length) return null;

  function importItems(source: FeedSource, ids: string[]) {
    const chosen = source.items.filter((item) => ids.includes(item.id));
    if (!chosen.length) return;
    setStore((current) => {
      let working = current;
      for (const item of chosen) working = { ...working, lessons: [...working.lessons, itemToLesson(source, item, working)] };
      return working;
    });
    const keys = chosen.map((item) => importKey(source.id, item.id));
    addImported(keys);
    setImported(readImported());
    setNotice(chosen.length === 1 ? `Đã thêm “${chosen[0].title}” vào thư viện.` : `Đã thêm ${chosen.length} bài vào thư viện.`);
  }

  return (
    <>
      <div className="section-head">
        <h2>Từ JP Tutor</h2>
        <button className="btn" disabled={busy} onClick={() => void refresh()}>{busy ? "Đang tải…" : "Làm mới"}</button>
      </div>
      {sources.map((source) => {
        const fresh = newItems(source, store.lessons, imported);
        const message = MESSAGES[status[source.id] ?? "unchanged"];
        return (
          <div key={source.id} data-testid="feed-source">
            <p className="section-sub">Cập nhật lần cuối: {ago(source.lastSyncedAt)}</p>
            {message && <p className="progress-note" role="status">{message}</p>}
            {fresh.length === 0
              ? <p className="section-sub">{source.items.length ? "Bạn đã thêm hết các bài hiện có." : "Chưa có bài nào. Gửi video cho Tamu để tạo bài."}</p>
              : (
                <>
                  <div className="card-actions" style={{ marginTop: 0, marginBottom: 8 }}>
                    <button className="btn primary" onClick={() => importItems(source, fresh.map((item) => item.id))}>Thêm tất cả ({fresh.length})</button>
                  </div>
                  {fresh.map((item) => (
                    <article className="card" key={item.id} data-testid={`feed-item-${item.id}`}>
                      <div className="card-row">
                        <span className="cover" aria-hidden="true">{item.title.trim().charAt(0).toUpperCase() || "K"}</span>
                        <div className="card-main">
                          <h3>{item.title}</h3>
                          <p>{item.sentences.length} câu{item.published ? ` · ${new Date(item.published).toLocaleDateString("vi-VN")}` : ""}</p>
                        </div>
                        <button className="btn" onClick={() => importItems(source, [item.id])}>Thêm vào thư viện</button>
                      </div>
                    </article>
                  ))}
                </>
              )}
          </div>
        );
      })}
    </>
  );
}
