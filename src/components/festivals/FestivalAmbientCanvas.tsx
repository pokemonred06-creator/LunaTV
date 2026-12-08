'use client';

import React, { useEffect, useRef } from 'react';

import type { FestivalId } from '@/lib/festivals';

type FestivalIntensity = 'light' | 'normal' | 'heavy';

interface FestivalAmbientCanvasProps {
  festivalId: FestivalId;
  intensity: FestivalIntensity;
  isMobile: boolean;
}

interface AmbientParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
  phase: number;
  spin: number;
  tone: number;
}

const DPR_CAP = 1.5;

export const FestivalAmbientCanvas: React.FC<FestivalAmbientCanvasProps> = ({
  festivalId,
  intensity,
  isMobile,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let raf = 0;

    const resize = () => {
      const dpr = Math.min(DPR_CAP, window.devicePixelRatio || 1);
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();
    window.addEventListener('resize', resize);

    const baseCount =
      intensity === 'heavy' ? 42 : intensity === 'normal' ? 28 : 16;
    const mobileMult = isMobile ? 0.45 : 1;
    const count =
      festivalId === 'lantern-festival'
        ? Math.max(6, Math.round((baseCount * mobileMult) / 2.2))
        : Math.max(8, Math.round(baseCount * mobileMult));

    const upward =
      festivalId === 'spring-festival' || festivalId === 'lantern-festival';

    const particles: AmbientParticle[] = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * (festivalId === 'dragon-boat' ? 22 : 14),
      vy: upward ? -(16 + Math.random() * 24) : 18 + Math.random() * 28,
      size: 2.2 + Math.random() * 4.2,
      alpha: 0.25 + Math.random() * 0.48,
      phase: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 0.9,
      tone: Math.random(),
    }));

    const RENDER_INTERVAL = 1000 / 24;
    let lastTime = performance.now();
    let accum = RENDER_INTERVAL;

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (document.hidden || document.fullscreenElement) return;

      const rawMs = now - lastTime;
      lastTime = now;
      accum += rawMs;
      if (accum < RENDER_INTERVAL) return;

      const dt = Math.min(accum / 1000, 0.1);
      accum = 0;

      ctx.clearRect(0, 0, width, height);
      const t = now * 0.001;

      for (const p of particles) {
        p.x += (p.vx + Math.sin(t * 1.4 + p.phase) * 10) * dt;
        p.y += p.vy * dt;

        if (upward && p.y < -28) {
          p.y = height + 24;
          p.x = Math.random() * width;
        } else if (!upward && p.y > height + 20) {
          p.y = -18;
          p.x = Math.random() * width;
        }
        if (p.x > width + 24) p.x = -20;
        if (p.x < -24) p.x = width + 20;

        ctx.save();
        ctx.globalAlpha = p.alpha * (0.78 + 0.22 * Math.sin(t * 2.4 + p.phase));

        if (festivalId === 'christmas') {
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.48, 0, Math.PI * 2);
          ctx.fill();
        } else if (
          festivalId === 'spring-festival' ||
          festivalId === 'new-year'
        ) {
          ctx.fillStyle = p.tone > 0.35 ? '#fbbf24' : '#f87171';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.5, 0, Math.PI * 2);
          ctx.fill();
        } else if (festivalId === 'lantern-festival') {
          const r = p.size * 2.2;
          const grad = ctx.createRadialGradient(p.x, p.y, 1, p.x, p.y, r);
          grad.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
          grad.addColorStop(0.5, 'rgba(249, 115, 22, 0.38)');
          grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fb923c';
          ctx.fillRect(
            p.x - p.size * 0.45,
            p.y - p.size * 0.7,
            p.size * 0.9,
            p.size * 1.2,
          );
        } else if (festivalId === 'mid-autumn') {
          ctx.fillStyle = p.tone > 0.25 ? '#fbbf24' : '#fef08a';
          ctx.translate(p.x, p.y);
          ctx.rotate(p.phase + t * p.spin);
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 0.68, p.size * 0.38, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (festivalId === 'dragon-boat') {
          ctx.fillStyle = p.tone > 0.3 ? '#10b981' : '#34d399';
          ctx.translate(p.x, p.y);
          ctx.rotate(p.phase + t * p.spin);
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 1.15, p.size * 0.36, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (festivalId === 'qixi') {
          ctx.fillStyle = p.tone > 0.45 ? '#f9a8d4' : '#a5b4fc';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.48, 0, Math.PI * 2);
          ctx.fill();
        } else if (festivalId === 'halloween') {
          ctx.fillStyle = p.tone > 0.4 ? '#fb923c' : '#a855f7';
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 0.52, 0, Math.PI * 2);
          ctx.fill();
        } else if (festivalId === 'valentines') {
          ctx.fillStyle = p.tone > 0.3 ? '#fb7185' : '#f43f5e';
          ctx.translate(p.x, p.y);
          ctx.rotate(p.phase + t * p.spin);
          ctx.beginPath();
          ctx.ellipse(0, 0, p.size * 0.85, p.size * 0.52, 0, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.restore();
      }
    };

    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
    };
  }, [festivalId, intensity, isMobile]);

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
