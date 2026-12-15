"use client";

import { useEffect, useRef } from "react";

const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';

/**
 * Shared dialog keyboard behaviour (WCAG 2.1.1 / 2.4.3), generalised from the
 * library card menu in my-lessons/page.tsx: on open, focus the first focusable
 * element in the dialog; Tab/Shift+Tab wrap inside it; Escape closes; on
 * unmount/close, focus returns to whatever opened the dialog.
 */
export function useDialogFocus(active: boolean, onClose: () => void) {
  const ref = useRef<HTMLElement | null>(null);
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });

  useEffect(() => {
    if (!active) return;
    const node = ref.current;
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () =>
      node ? Array.from(node.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => !el.hasAttribute("disabled")) : [];
    // Prefer an element marked data-autofocus (the guide input, r2-A N-2/N-4):
    // opening a dialog should land on its main content, not the first chrome button.
    (node?.querySelector<HTMLElement>("[data-autofocus]") ?? focusables()[0] ?? node)?.focus();

    const onKey = (event: KeyboardEvent) => {
      if (!node) return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) { event.preventDefault(); return; }
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      if (previouslyFocused?.isConnected) previouslyFocused.focus();
      else if (previouslyFocused) previouslyFocused.focus();
    };
  }, [active]);

  return ref;
}
