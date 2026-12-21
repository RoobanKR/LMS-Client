"use client";

import * as React from "react";

/* A modal that refuses overlay-click dismissal still has to answer the click.
   Swallowing it silently is worse than closing: the user gets no signal, tries
   again harder, and concludes the dialog is stuck. This hook owns that answer —
   a ref to pin on the dialog element, and a `blink()` to call from whichever
   handler swallowed the dismiss. */
export function useModalBlink<T extends HTMLElement = HTMLDivElement>() {
  const ref = React.useRef<T | null>(null);

  const blink = React.useCallback(() => blinkBox(ref.current), []);

  return { ref, blink };
}

const OUTLINE = { outlineStyle: "solid", outlineWidth: "3px", outlineOffset: "3px", easing: "ease-in-out" };

/** Blinks one element.
 *
 *  Only its outline moves. The kit Modal centres itself with transforms and
 *  paints its own shadow, and an outline touches neither, nor the layout.
 *
 *  Played with `animate()`, not a CSS class: the shadcn Dialog reads its own
 *  CSS `animation` to know when it has finished closing, so a class setting
 *  that property took its closing fade away and could leave it on screen. */
export function blinkBox(el: Element | null | undefined) {
  if (!(el instanceof HTMLElement)) return;
  const off = { ...OUTLINE, outlineColor: "transparent" };
  const on = { ...OUTLINE, outlineColor: "var(--brand)" };
  // Reduced motion still needs the refusal to register: one slow fade instead
  // of the double flash, so it reads without strobing.
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (calm) el.animate([off, on, off], 600);
  else el.animate([off, on, off, on, off, off], 500);
}

/** Click handler for the dimmed background of a hand-made pop-up. A pop-up
 *  closes only from its own X / Cancel, so a click on the background blinks
 *  the box — the background's child, or the element next to it. Clicks inside
 *  the box are ignored. */
export function blinkOutside(event: React.MouseEvent<HTMLElement>) {
  const background = event.currentTarget;
  if (event.target !== background) return;
  const inside = Array.from(background.children).find((el) => el.tagName !== "STYLE");
  blinkBox(inside ?? background.nextElementSibling);
}
