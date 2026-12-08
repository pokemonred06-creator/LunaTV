/* global jest, describe, it, expect, beforeEach, afterEach */
import { act, cleanup, render, waitFor } from '@testing-library/react';
import React from 'react';

import { FESTIVAL_IDS } from '@/lib/festivals';

import { FestivalLogoOrnament } from '@/components/festivals/FestivalLogoOrnament';
import {
  FestivalSidebarDivider,
  FestivalSidebarFooter,
} from '@/components/festivals/FestivalSidebarAccent';
import { FestivalViewportChrome } from '@/components/festivals/FestivalViewportChrome';
import { SeasonalEffectsProvider } from '@/components/SeasonalEffectsProvider';

let mockPathname = '/';

jest.mock('next/navigation', () => ({
  usePathname: () => mockPathname,
}));

jest.mock('@/components/SeasonalEffects', () => ({
  SeasonalEffects: () => null,
}));

describe('festival coverage across all pages', () => {
  beforeEach(() => {
    mockPathname = '/';
    sessionStorage.clear();
    localStorage.clear();
    delete document.documentElement.dataset.festival;
    delete document.documentElement.dataset.festivalSuppressed;
    window.history.replaceState({}, '', '/');
  });

  afterEach(() => {
    cleanup();
    jest.restoreAllMocks();
  });

  it('activates data-festival and renders viewport chrome & sidebar accents for all 9 festivals', () => {
    for (const id of FESTIVAL_IDS) {
      mockPathname = '/douban';
      window.history.replaceState({}, '', `/douban?festival=${id}`);

      const { container, unmount } = render(
        <SeasonalEffectsProvider
          initialConfig={{
            enabled: true,
            festivalsEnabled: true,
            festivalMode: 'auto',
            festivalScope: 'all',
            uiDecorationLevel: 'standard',
          }}
        >
          <div data-testid='logo-wrap'>
            <FestivalLogoOrnament size='md' />
          </div>
          <div data-testid='chrome-wrap'>
            <FestivalViewportChrome />
          </div>
          <div data-testid='divider-wrap'>
            <FestivalSidebarDivider />
          </div>
          <div data-testid='footer-wrap'>
            <FestivalSidebarFooter isCollapsed={false} />
          </div>
        </SeasonalEffectsProvider>,
      );

      expect(document.documentElement.dataset.festival).toBe(id);
      expect(
        document.documentElement.dataset.festivalSuppressed,
      ).toBeUndefined();
      expect(
        container.querySelector('[data-testid="chrome-wrap"]')?.children.length,
      ).toBeGreaterThan(0);
      expect(
        container.querySelector('[data-testid="divider-wrap"]')?.children
          .length,
      ).toBe(1);
      expect(
        container.querySelector('[data-testid="footer-wrap"]')?.children.length,
      ).toBeGreaterThan(0);

      unmount();
    }
  });

  it('keeps festival theme active on /play and /live and offsets player back-button chrome', () => {
    mockPathname = '/play';
    window.history.replaceState({}, '', '/play?festival=spring-festival');

    const { container, rerender } = render(
      <SeasonalEffectsProvider
        initialConfig={{
          enabled: true,
          festivalsEnabled: true,
          festivalMode: 'auto',
          festivalScope: 'all',
          uiDecorationLevel: 'standard',
        }}
      >
        <FestivalViewportChrome />
      </SeasonalEffectsProvider>,
    );

    expect(document.documentElement.dataset.festival).toBe('spring-festival');
    expect(document.documentElement.dataset.festivalSuppressed).toBeUndefined();
    expect(container.innerHTML).toContain('left-16');

    mockPathname = '/live';
    window.history.replaceState({}, '', '/live');
    rerender(
      <SeasonalEffectsProvider
        initialConfig={{
          enabled: true,
          festivalsEnabled: true,
          festivalMode: 'auto',
          festivalScope: 'all',
          uiDecorationLevel: 'standard',
        }}
      >
        <FestivalViewportChrome />
      </SeasonalEffectsProvider>,
    );
    expect(document.documentElement.dataset.festival).toBe('spring-festival');
    expect(container.innerHTML).toContain('left-16');
  });

  it('persists ?festival= preview across client route navigation and resets with clear/off', () => {
    window.history.replaceState({}, '', '/?festival=christmas');

    const { rerender } = render(
      <SeasonalEffectsProvider
        initialConfig={{
          enabled: true,
          festivalsEnabled: true,
          festivalMode: 'auto',
          festivalScope: 'all',
          uiDecorationLevel: 'standard',
        }}
      >
        <div />
      </SeasonalEffectsProvider>,
    );

    expect(document.documentElement.dataset.festival).toBe('christmas');
    expect(sessionStorage.getItem('luna_festival_preview')).toBe('christmas');

    // Simulate navigating to /search without query param
    mockPathname = '/search';
    window.history.replaceState({}, '', '/search');
    rerender(
      <SeasonalEffectsProvider
        initialConfig={{
          enabled: true,
          festivalsEnabled: true,
          festivalMode: 'auto',
          festivalScope: 'all',
          uiDecorationLevel: 'standard',
        }}
      >
        <div />
      </SeasonalEffectsProvider>,
    );
    expect(document.documentElement.dataset.festival).toBe('christmas');

    // Clear preview
    mockPathname = '/admin';
    window.history.replaceState({}, '', '/admin?festival=clear');
    rerender(
      <SeasonalEffectsProvider
        initialConfig={{
          enabled: true,
          festivalsEnabled: true,
          festivalMode: 'auto',
          festivalScope: 'all',
          uiDecorationLevel: 'standard',
        }}
      >
        <div />
      </SeasonalEffectsProvider>,
    );
    expect(sessionStorage.getItem('luna_festival_preview')).toBeNull();
  });

  it('refreshes config live when seasonal-effects-updated event fires', async () => {
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        enabled: true,
        season: 'auto',
        intensity: 'light',
        festivalsEnabled: true,
        festivalMode: 'mid-autumn',
        festivalScope: 'all',
        uiDecorationLevel: 'festive',
      }),
    });
    global.fetch = fetchMock;

    render(
      <SeasonalEffectsProvider
        initialConfig={{
          enabled: true,
          festivalsEnabled: true,
          festivalMode: 'christmas',
          festivalScope: 'all',
          uiDecorationLevel: 'standard',
        }}
      >
        <div />
      </SeasonalEffectsProvider>,
    );

    expect(document.documentElement.dataset.festival).toBe('christmas');

    await act(async () => {
      window.dispatchEvent(new Event('seasonal-effects-updated'));
    });

    await waitFor(() => {
      expect(document.documentElement.dataset.festival).toBe('mid-autumn');
    });
    expect(fetchMock).toHaveBeenCalledWith('/api/seasonal-effects', {
      cache: 'no-store',
    });
  });
});
