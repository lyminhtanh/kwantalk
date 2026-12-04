"use client";

import { useEffect } from "react";

/** Shown instead of a broken screen when a page fails, for example while offline. Lessons are untouched. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Page failed to render", error);
  }, [error]);

  return (
    <div className="card" role="alert">
      <h3>Trang này chưa tải được</h3>
      <p>Có thể do mất mạng. Bài học và tiến độ của bạn vẫn còn nguyên trên máy.</p>
      <div className="card-actions">
        <button className="btn primary" onClick={reset}>Thử lại</button>
        {/* A full page load on purpose: it reaches the offline copy even when the in-app router cannot. */}
        <a className="btn" href="/my-lessons" style={{ display: "inline-grid", alignItems: "center" }}>Mở Thư viện</a>
      </div>
    </div>
  );
}
