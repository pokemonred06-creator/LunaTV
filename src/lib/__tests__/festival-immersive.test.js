/* global jest, describe, it, expect, beforeEach, afterEach */
import { cleanup, render } from '@testing-library/react';
import React from 'react';

import { FESTIVAL_BY_ID, FESTIVAL_IDS } from '@/lib/festivals';

import {
  createFestivalScene,
  drawFestivalScene,
  resizeFestivalScene,
  stepFestivalScene,
} from '@/components/festivals/festivalCanvasRenderers';
import { FestivalHeroRim } from '@/components/festivals/FestivalHeroRim';
import { FestivalLogoOrnament } from '@/components/festivals/FestivalLogoOrnament';
import { FestivalSidebarFooter } from '@/components/festivals/FestivalSidebarAccent';
import { FestivalViewportChrome } from '@/components/festivals/FestivalViewportChrome';
import {
  FestivalWelcomeBadge,
  FestivalWelcomeDecor,
} from '@/components/festivals/FestivalWelcomeDecor';
import { SeasonalEffectsProvider } from '@/components/SeasonalEffectsProvider';

let mockPathname = '/';

jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

jest.mock('@/components/LanguageProvider', () => ({
  useLanguage: () => ({
    convert: (text) => text,
  }),
}));

jest.mock('@/components/SeasonalEffects', () => ({
  SeasonalEffects: () => null,
}));

function createMockCanvasContext() {
  const gradientStub = { addColorStop: jest.fn() };
  return {
    clearRect: jest.fn(),
    save: jest.fn(),
    restore: jest.fn(),
    translate: jest.fn(),
    rotate: jest.fn(),
    scale: jest.fn(),
    beginPath: jest.fn(),
    closePath: jest.fn(),
    moveTo: jest.fn(),
    lineTo: jest.fn(),
    quadraticCurveTo: jest.fn(),
    bezierCurveTo: jest.fn(),
    arc: jest.fn(),
    ellipse: jest.fn(),
    fill: jest.fn(),
    stroke: jest.fn(),
    fillRect: jest.fn(),
    setTransform: jest.fn(),
    createRadialGradient: jest.fn(() => gradientStub),
    createLinearGradient: jest.fn(() => gradientStub),
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
  };
}

describe('immersive festival decoration system', () => {
  beforeEach(() => {
    mockPathname = '/';
    sessionStorage.clear();
    localStorage.clear();
    delete document.documentElement.dataset.festival;
    delete document.documentElement.dataset.decorationLevel;
    delete document.documentElement.dataset.festivalSuppressed;
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  it('creates, steps, and draws distinct canvas scenes for all 9 festivals cleanly', () => {
    for (const id of FESTIVAL_IDS) {
      for (const level of ['standard', 'festive']) {
        for (const isMobile of [false, true]) {
          for (const isPlayerRoute of [false, true]) {
            const width = isMobile ? 390 : 1280;
            const height = isMobile ? 844 : 800;
            const scene = createFestivalScene(id, width, height, {
              intensity: 'normal',
              decorationLevel: level,
              isMobile,
              isPlayerRoute,
            });

            expect(scene.particles.length).toBeGreaterThan(0);
            expect(scene.opacityScale).toBe(
              isPlayerRoute ? 0.55 : level === 'festive' ? 1.12 : 1.0,
            );

            if (id === 'new-year') {
              expect(scene.fireworks.length).toBeGreaterThan(0);
            } else if (id === 'qixi') {
              expect(scene.shootingStars.length).toBeGreaterThan(0);
            } else if (id === 'halloween') {
              expect(scene.bats.length).toBeGreaterThan(0);
            } else if (id === 'mid-autumn') {
              expect(scene.mistBands.length).toBeGreaterThan(0);
            }

            if (isPlayerRoute) {
              for (const rocket of scene.fireworks) {
                expect(rocket.x < width * 0.22 || rocket.x > width * 0.78).toBe(
                  true,
                );
              }
              for (const star of scene.shootingStars) {
                expect(star.y).toBeLessThanOrEqual(height * 0.2);
              }
            }

            stepFestivalScene(scene, 0.033, 4.2, { x: 8, y: -2 });
            resizeFestivalScene(scene, width + 40, height);
            stepFestivalScene(scene, 0.033, 4.25, { x: -6, y: 1 });

            for (const p of scene.particles) {
              expect(Number.isFinite(p.x)).toBe(true);
              expect(Number.isFinite(p.y)).toBe(true);
              expect(Number.isFinite(p.tumblePhase)).toBe(true);
            }

            const ctx = createMockCanvasContext();
            expect(() => drawFestivalScene(ctx, scene, 4.25)).not.toThrow();
            expect(ctx.clearRect).toHaveBeenCalledTimes(1);
            expect(ctx.save).toHaveBeenCalled();
            expect(ctx.restore).toHaveBeenCalled();
          }
        }
      }
    }
  });

  it('renders non-empty DOM chrome, rims, logo ornaments, badges, welcome art, and sidebar footers for all 9 festivals', () => {
    for (const id of FESTIVAL_IDS) {
      mockPathname = '/';
      window.history.replaceState({}, '', `/?festival=${id}`);

      const { container, unmount } = render(
        <SeasonalEffectsProvider
          initialConfig={{
            enabled: true,
            festivalsEnabled: true,
            festivalMode: 'auto',
            festivalScope: 'all',
            uiDecorationLevel: 'festive',
          }}
        >
          <div data-testid='logo'>
            <FestivalLogoOrnament size='md' />
          </div>
          <div data-testid='hero-rim'>
            <FestivalHeroRim />
          </div>
          <div data-testid='chrome'>
            <FestivalViewportChrome />
          </div>
          <div data-testid='welcome'>
            <FestivalWelcomeDecor />
          </div>
          <div data-testid='badge'>
            <FestivalWelcomeBadge />
          </div>
          <div data-testid='sidebar-footer'>
            <FestivalSidebarFooter isCollapsed={false} />
          </div>
        </SeasonalEffectsProvider>,
      );

      for (const testId of [
        'logo',
        'hero-rim',
        'chrome',
        'welcome',
        'badge',
        'sidebar-footer',
      ]) {
        const el = container.querySelector(`[data-testid="${testId}"]`);
        expect(el?.children.length).toBeGreaterThan(0);
      }

      const badgeText =
        container.querySelector('[data-testid="badge"]')?.textContent || '';
      expect(badgeText).toContain(FESTIVAL_BY_ID[id].shortLabel);

      unmount();
    }
  });

  it('syncs html data-decoration-level attribute and clears it on ?festival=off', () => {
    for (const level of ['subtle', 'standard', 'festive']) {
      window.history.replaceState({}, '', '/?festival=mid-autumn');
      const { unmount } = render(
        <SeasonalEffectsProvider
          initialConfig={{
            enabled: true,
            festivalsEnabled: true,
            festivalMode: 'auto',
            festivalScope: 'all',
            uiDecorationLevel: level,
          }}
        >
          <div />
        </SeasonalEffectsProvider>,
      );

      expect(document.documentElement.dataset.festival).toBe('mid-autumn');
      expect(document.documentElement.dataset.decorationLevel).toBe(level);
      unmount();
    }

    window.history.replaceState({}, '', '/?festival=off');
    render(
      <SeasonalEffectsProvider
        initialConfig={{
          enabled: true,
          festivalsEnabled: true,
          festivalMode: 'christmas',
          festivalScope: 'all',
          uiDecorationLevel: 'festive',
        }}
      >
        <div />
      </SeasonalEffectsProvider>,
    );

    expect(document.documentElement.dataset.festival).toBeUndefined();
    expect(document.documentElement.dataset.decorationLevel).toBeUndefined();
  });

  it('applies mobile header offset class to FestivalViewportChrome when belowMobileHeader is set', () => {
    window.history.replaceState({}, '', '/?festival=christmas');

    const { container } = render(
      <SeasonalEffectsProvider
        initialConfig={{
          enabled: true,
          festivalsEnabled: true,
          festivalMode: 'auto',
          festivalScope: 'all',
          uiDecorationLevel: 'standard',
        }}
      >
        <FestivalViewportChrome belowMobileHeader />
      </SeasonalEffectsProvider>,
    );

    expect(container.innerHTML).toContain(
      'top-[calc(48px+env(safe-area-inset-top,0px))]',
    );
  });
});
