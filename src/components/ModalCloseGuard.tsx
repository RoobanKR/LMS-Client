"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

// What counts as working in a modal, besides typing: pressing any control.
const CONTROL =
  "button, a, select, label, summary, input[type=checkbox], input[type=radio], [role=button], [role=option], " +
  "[role=checkbox], [role=radio], [role=switch], [role=tab], [role=combobox], [role=menuitem]";

/** The modal an element sits in: the nearest dialog, or fixed layer. */
function modalOf(element: Element | null): Element | null {
  for (let el = element; el && el !== document.body; el = el.parentElement) {
    const role = el.getAttribute("role");
    if (role === "dialog" || role === "alertdialog" || getComputedStyle(el).position === "fixed") return el;
  }
  return null;
}

/**
 * Asks before closing a modal throws work away. A modal nobody touched closes
 * at once; after any typing, choosing or pressing inside it, its X and its
 * Close / Cancel / Back buttons ask first.
 *
 * One listener serves every modal: a close button only needs the
 * `data-modal-close` mark (its red look comes from globals.css). A modal that
 * already asks about its own changes uses `data-modal-close="own"`. A Close,
 * Cancel or Back button that closes the modal takes `data-modal-dismiss`,
 * which keeps its own look.
 *
 * Mount once, near the root.
 */
export function ModalCloseGuard() {
  const [closing, setClosing] = useState<HTMLElement | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const touched = useRef(new WeakSet<Element>());

  useEffect(() => {
    const touch = (target: EventTarget | null) => {
      const modal = target instanceof Element ? modalOf(target) : null;
      if (modal) touched.current.add(modal);
    };
    const onEdit = (event: Event) => {
      if (event.isTrusted) touch(event.target);
    };
    const onClick = (event: MouseEvent) => {
      // Clicks made by code, the confirmed close below included, pass through.
      if (!event.isTrusted || !(event.target instanceof Element)) return;
      const close = event.target.closest<HTMLElement>("[data-modal-close], [data-modal-dismiss]");
      if (!close) {
        if (event.target.closest(CONTROL)) touch(event.target);
        return;
      }
      const modal = modalOf(close);
      if (close.dataset.modalClose === "own" || !modal || !touched.current.has(modal)) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setClosing(close);
    };
    // On window, so these run before React's and Radix's own listeners.
    window.addEventListener("input", onEdit, true);
    window.addEventListener("change", onEdit, true);
    window.addEventListener("drop", onEdit, true);
    window.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("input", onEdit, true);
      window.removeEventListener("change", onEdit, true);
      window.removeEventListener("drop", onEdit, true);
      window.removeEventListener("click", onClick, true);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!closing || !dialog) return;
    // The browser's own modal layer sits above every z-index in the app.
    dialog.showModal();
    // The modal underneath must not take these as its own: Escape would close
    // it, and a press here is a press outside it.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopImmediatePropagation();
      setClosing(null);
    };
    const keepInside = (event: Event) => event.stopPropagation();
    window.addEventListener("keydown", onKeyDown, true);
    dialog.addEventListener("pointerdown", keepInside);
    dialog.addEventListener("mousedown", keepInside);
    dialog.addEventListener("focusin", keepInside);
    return () => {
      window.removeEventListener("keydown", onKeyDown, true);
      dialog.removeEventListener("pointerdown", keepInside);
      dialog.removeEventListener("mousedown", keepInside);
      dialog.removeEventListener("focusin", keepInside);
      dialog.close();
    };
  }, [closing]);

  if (!closing) return null;

  const closeModal = () => {
    const modal = modalOf(closing);
    if (modal) touched.current.delete(modal);
    setClosing(null);
    closing.click();
  };

  return createPortal(
    <dialog
      ref={dialogRef}
      aria-labelledby="modal-close-title"
      aria-describedby="modal-close-text"
      className="pointer-events-auto m-auto w-[calc(100vw-32px)] max-w-[400px] rounded-xl border border-hairline bg-surface p-5 text-center shadow-xl backdrop:bg-ink-900/40"
    >
      <div className="mx-auto mb-3 flex size-11 items-center justify-center rounded-full border border-warn-500/20 bg-warn-50">
        <AlertTriangle size={20} className="text-warn-500" />
      </div>
      <h3 id="modal-close-title" className="mb-1 text-md font-semibold text-heading">
        Close this window?
      </h3>
      <p id="modal-close-text" className="text-sm leading-relaxed text-subtle">
        Anything you haven&apos;t saved will be lost.
      </p>
      <div className="mt-5 flex justify-center gap-2">
        <Button variant="outline" size="sm" autoFocus onClick={() => setClosing(null)}>
          Stay here
        </Button>
        <Button variant="destructive" size="sm" onClick={closeModal}>
          Yes, close
        </Button>
      </div>
    </dialog>,
    document.body
  );
}
