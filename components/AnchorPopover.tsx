"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type RefObject,
} from "react";
import type { Anchor } from "@/lib/types";
import { anchorBox } from "@/lib/ui";

const GAP = 14; // breathing room between the mark and the card
const EDGE = 10; // never closer than this to the stage edge

// Below this width there is no room to float a card beside its mark, so the card
// becomes a bottom sheet. One breakpoint, kept in one place: CSS only styles
// `.is-sheet` and never repeats the media query.
const SHEET_QUERY = "(max-width: 700px)";

const sheetMedia = () => window.matchMedia(SHEET_QUERY);

function subscribeSheet(onChange: () => void) {
  const media = sheetMedia();
  media.addEventListener("change", onChange);
  // Rotation and window resizing cross the breakpoint too, and a card that was
  // floating on a wide screen must become a sheet without a reload.
  window.addEventListener("resize", onChange);
  return () => {
    media.removeEventListener("change", onChange);
    window.removeEventListener("resize", onChange);
  };
}

/** True when the card has to sit as a sheet rather than beside the mark. */
function useSheet(): boolean {
  return useSyncExternalStore(subscribeSheet, () => sheetMedia().matches, () => false);
}

/**
 * How far the stage's floating overlays (tool bar, tool hint) reach up into it.
 * Measured, not guessed: the bar wraps onto a second row on narrower screens, a
 * fixed number would either hide the Post button or leave a hole. Zero when the
 * stage has nothing floating over it.
 */
function bottomOverlay(stage: HTMLElement): number {
  const wrap = stage.parentElement;
  if (!wrap) return 0;
  const bottom = stage.getBoundingClientRect().bottom;
  let top = bottom;
  for (const node of Array.from(wrap.querySelectorAll<HTMLElement>("[data-stage-overlay]"))) {
    top = Math.min(top, node.getBoundingClientRect().top);
  }
  const overlap = bottom - top;
  return overlap > 0 ? overlap + GAP : 0;
}

/**
 * The comment card floats over the page next to the mark it belongs to: to the left
 * of it first, then above it, then right, then below. Whichever side wins, the card
 * never sits on top of the marked area, so you can read the note and stare at the
 * spot at the same time. On a phone the card is a sheet instead and CSS places it.
 */
export function AnchorPopover({
  anchor,
  stageRef,
  imageRef,
  thread = false,
  children,
}: {
  anchor: Anchor;
  stageRef: RefObject<HTMLDivElement | null>;
  imageRef: RefObject<HTMLImageElement | null>;
  thread?: boolean;
  children: ReactNode;
}) {
  const card = useRef<HTMLDivElement>(null);
  const sheet = useSheet();
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  const place = useCallback(() => {
    const stage = stageRef.current;
    const image = imageRef.current;
    const node = card.current;
    if (sheet || !stage || !image || !node) {
      // The sheet is placed by CSS, so any cap from the floating card must go.
      if (node) node.style.maxHeight = "";
      return;
    }

    const stageRect = stage.getBoundingClientRect();
    const imageRect = image.getBoundingClientRect();
    if (!imageRect.width || !imageRect.height) return;

    // The card is rendered inside the stage's scroll area, so the stage clips it:
    // fit it to the room the page leaves before measuring, or a long composer
    // loses its field and its Post button past the fold.
    const overlay = bottomOverlay(stage);
    const room = Math.max(180, stage.clientHeight - EDGE * 2 - overlay);
    if (node.offsetHeight > room) node.style.maxHeight = `${room}px`;
    else if (node.offsetHeight < room - 1 && node.style.maxHeight) node.style.maxHeight = "";

    // Where the page starts, in the stage's scroll space — the same space the card
    // is positioned in, so the two never disagree however far the page is scrolled.
    const originX = imageRect.left - stageRect.left + stage.scrollLeft;
    const originY = imageRect.top - stageRect.top + stage.scrollTop;

    const box = anchorBox(anchor);
    let left = originX + box.x * imageRect.width;
    let top = originY + box.y * imageRect.height;
    let width = box.w * imageRect.width;
    let height = box.h * imageRect.height;
    if (width < 24 && height < 24) {
      // a dropped pin: keep its 26px dot clear
      left -= 13;
      top -= 13;
      width = 26;
      height = 26;
    }
    const right = left + width;
    const bottom = top + height;

    const cardWidth = node.offsetWidth;
    const cardHeight = node.offsetHeight;

    // The part of the stage you can actually see, in the same scroll space.
    const minLeft = stage.scrollLeft + EDGE;
    const minTop = stage.scrollTop + EDGE;
    const maxLeft = stage.scrollLeft + stage.clientWidth - EDGE - cardWidth;
    const maxTop = stage.scrollTop + stage.clientHeight - EDGE - overlay - cardHeight;

    const clamp = (value: number, min: number, max: number) =>
      Math.max(min, Math.min(Math.max(min, max), value));

    const leftOf = left - GAP - cardWidth;
    const above = top - GAP - cardHeight;
    const rightOf = right + GAP;
    const below = bottom + GAP;

    let next: { left: number; top: number };
    if (leftOf >= minLeft) {
      next = { left: leftOf, top: clamp(top, minTop, maxTop) };
    } else if (above >= minTop) {
      next = { left: clamp(left, minLeft, maxLeft), top: above };
    } else if (rightOf <= maxLeft) {
      next = { left: rightOf, top: clamp(top, minTop, maxTop) };
    } else if (below <= maxTop) {
      next = { left: clamp(left, minLeft, maxLeft), top: below };
    } else {
      // Marked area fills the screen: give it the best corner we can.
      next = { left: leftOf, top: above };
    }

    const placed = {
      left: clamp(next.left, minLeft, maxLeft),
      top: clamp(next.top, minTop, maxTop),
    };
    // Scrolling re-places every frame: keep the same state when nothing moved so
    // the card does not re-render for every pixel of a long page.
    setPos((prev) =>
      prev && prev.left === placed.left && prev.top === placed.top ? prev : placed,
    );
  }, [anchor, imageRef, sheet, stageRef]);

  useLayoutEffect(() => {
    setPos(null);
    place();
  }, [place]);

  useEffect(() => {
    const node = card.current;
    const stage = stageRef.current;
    const image = imageRef.current;
    if (!node || sheet) return;
    const overlays = Array.from(
      stage?.parentElement?.querySelectorAll<HTMLElement>("[data-stage-overlay]") ?? [],
    );
    const observer = new ResizeObserver(() => place());
    observer.observe(node);
    if (stage) observer.observe(stage);
    for (const overlay of overlays) observer.observe(overlay);
    window.addEventListener("resize", place);
    image?.addEventListener("load", place);

    // The card lives in the stage's scroll space, but it is clamped into the part
    // of that space you can see. That band moves as the page scrolls — picking a
    // note from the list scrolls to it — so follow it. Scroll events already come
    // at most once a frame, and place() keeps its state when nothing moved.
    stage?.addEventListener("scroll", place, { passive: true });

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", place);
      image?.removeEventListener("load", place);
      stage?.removeEventListener("scroll", place);
    };
  }, [place, imageRef, stageRef, sheet]);

  return (
    <div
      ref={card}
      className={`popover anchor-popover${thread ? " is-thread" : ""}${sheet ? " is-sheet" : ""}`}
      style={
        sheet
          ? undefined
          : {
              left: pos ? pos.left : 0,
              top: pos ? pos.top : 0,
              visibility: pos ? "visible" : "hidden",
            }
      }
    >
      {children}
    </div>
  );
}
