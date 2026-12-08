'use client';

import React, { useEffect, useRef } from 'react';

import type { FestivalId, UiDecorationLevel } from '@/lib/festivals';

import {
  createFestivalScene,
  drawFestivalScene,
  type FestivalIntensity,
  resizeFestivalScene,
  stepFestivalScene,
} from './festivalCanvasRenderers';

interface FestivalAmbientCanvasProps {
  festivalId: FestivalId;
  intensity: FestivalIntensity;
  decorationLevel?: UiDecorationLevel;
  isMobile: boolean;
  isPlayerRoute?: boolean;
}

const DPR_CAP = 1.5;

export const FestivalAmbientCanvas: React.FC<FestivalAmbientCanvasProps> = ({
  festivalId,
  intensity,
  decorationLevel = 'standard',
  isMobile,
  isPlayerRoute = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pointerWindRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lastPointerXRef = useRef<number | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const scene = createFestivalScene(
      festivalId,
      window.innerWidth,
      window.innerHeight,
      { intensity, decorationLevel, isMobile, isPlayerRoute },
    );

    const resize = () => {
      const dpr = Math.min(DPR_CAP, window.devicePixelRatio || 1);
      const width = window.innerWidth;
      const height = window.innerHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      resizeFestivalScene(scene, width, height);
    };

    resize();
    window.addEventListener('resize', resize);

    const handlePointerMove = (event: PointerEvent) => {
      if (lastPointerXRef.current !== null) {
        const dx = event.clientX - lastPointerXRef.current;
        const clamped = Math.max(-24, Math.min(24, dx * 0.45));
        pointerWindRef.current.x =
          pointerWindRef.current.x * 0.6 + clamped * 0.4;
      }
      lastPointerXRef.current = event.clientX;
    };

    if (!isMobile) {
      window.addEventListener('pointermove', handlePointerMove, {
        passive: true,
      });
    }

    const RENDER_INTERVAL = 1000 / 30;
    let lastTime = performance.now();
    let accum = RENDER_INTERVAL;
    let raf = 0;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      const doc = document as Document & {
        webkitFullscreenElement?: Element | null;
      };
      if (
        document.hidden ||
        document.fullscreenElement ||
        doc.webkitFullscreenElement
      ) {
        return;
      }

      const rawMs = now - lastTime;
      lastTime = now;
      accum += rawMs;
      if (accum < RENDER_INTERVAL) return;

      const dt = Math.min(accum / 1000, 0.1);
      accum = 0;

      stepFestivalScene(scene, dt, now * 0.001, pointerWindRef.current);
      pointerWindRef.current.x *= 0.92;
      pointerWindRef.current.y *= 0.92;
      drawFestivalScene(ctx, scene, now * 0.001);
    };

    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      if (!isMobile) {
        window.removeEventListener('pointermove', handlePointerMove);
      }
      lastPointerXRef.current = null;
      pointerWindRef.current = { x: 0, y: 0 };
    };
  }, [festivalId, intensity, decorationLevel, isMobile, isPlayerRoute]);

  return (
    <canvas
      ref={canvasRef}
      style={{
        position: 'absolute',
        inset: 0,
        width: '100%',
        height: '100%',
        pointerEvents: 'none',
      }}
    />
  );
};
