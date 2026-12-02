'use client';

import type { RefObject } from 'react';
import { useEffect, useRef, useState } from 'react';

import { getVisiblePlayerViewport } from '@/lib/player-fullscreen';

/**
 * Reserve room for the complete inline portrait player above the mobile rail.
 * Document anchoring is deliberately conservative: scrolling (even across a
 * source change) must not grant a height that clips after returning to the top.
 */
export function usePlayerInlineHeight(
  frameRef: RefObject<HTMLElement | null>,
  active: boolean,
  sourceKey: string,
): number | undefined {
  const [height, setHeight] = useState<number>();
  const reportedHeight = useRef<number | undefined>(undefined);

  useEffect(() => {
    const publish = (next: number | undefined) => {
      if (reportedHeight.current === next) return;
      reportedHeight.current = next;
      setHeight(next);
    };
    if (!active || !frameRef.current) {
      publish(undefined);
      return;
    }

    let observer: ResizeObserver | undefined;
    const observedNavigation = new Set<HTMLElement>();
    const visual = window.visualViewport;
    const measure = () => {
      const frame = frameRef.current;
      // Fullscreen moves the stable player host to body. Do not let that body
      // resize or the temporarily empty frame erase the inline return budget.
      if (!frame?.querySelector('.player-container')) return;

      const viewport = getVisiblePlayerViewport(
        window.innerWidth,
        window.innerHeight,
        window.visualViewport || undefined,
      );
      if (viewport.width <= 0 || viewport.height <= 0) return;
      let bottom = viewport.top + viewport.height;
      const right = viewport.left + viewport.width;
      document.querySelectorAll<HTMLElement>('[data-mobile-bottom-nav]').forEach((nav) => {
        if (observer && !observedNavigation.has(nav)) {
          observedNavigation.add(nav);
          observer.observe(nav);
        }
        const style = window.getComputedStyle(nav);
        if (nav.hidden || style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') return;
        const bounds = nav.getBoundingClientRect();
        if (
          !Number.isFinite(bounds.top) ||
          bounds.width <= 0 || bounds.height <= 0 ||
          bounds.bottom <= viewport.top || bounds.top >= bottom ||
          bounds.right <= viewport.left || bounds.left >= right
        ) return;
        bottom = Math.min(bottom, bounds.top);
      });

      const bounds = frame.getBoundingClientRect();
      const scrollY = Number.isFinite(window.scrollY) ? window.scrollY : 0;
      const documentTop = Math.max(0, bounds.top + scrollY);
      if (!Number.isFinite(documentTop)) return;
      const available = Math.floor(bottom - documentTop - 8);
      const next = available > 0 ? Math.max(160, available) : undefined;
      publish(next);
    };

    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      observer.observe(document.body);
    }
    measure();
    window.addEventListener('resize', measure);
    visual?.addEventListener('resize', measure);
    visual?.addEventListener('scroll', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      visual?.removeEventListener('resize', measure);
      visual?.removeEventListener('scroll', measure);
    };
  }, [frameRef, active, sourceKey]);

  return height;
}
