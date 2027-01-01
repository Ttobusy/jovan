"use client";

import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useLayoutEffect, type RefObject } from "react";

gsap.registerPlugin(ScrollTrigger);
const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export const WIDE = "(min-width: 1024px) and (prefers-reduced-motion: no-preference)";
export const NARROW = "(max-width: 1023px) and (prefers-reduced-motion: no-preference)";

type Build = (root: HTMLElement) => void;

/**
 * One scroll scene, with its own choreography for wide and narrow screens.
 * With reduced motion neither runs, and the markup is already the finished
 * picture. Scrolling itself is never touched.
 */
export function useScene(ref: RefObject<HTMLElement | null>, wide: Build, narrow: Build) {
  useIsoLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const mm = gsap.matchMedia(root);
    mm.add(WIDE, () => wide(root));
    mm.add(NARROW, () => narrow(root));
    return () => mm.revert();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
}

export { gsap, ScrollTrigger };
