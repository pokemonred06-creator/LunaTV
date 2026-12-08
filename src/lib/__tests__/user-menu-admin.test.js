/* global jest, describe, it, expect, beforeEach, afterEach */
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from '@testing-library/react';
import React from 'react';

import { getAuthInfoFromBrowserCookie } from '@/lib/auth/client';

import { SeasonalEffectsProvider } from '@/components/SeasonalEffectsProvider';
import { SiteProvider } from '@/components/SiteProvider';
import { UserMenu } from '@/components/UserMenu';

const mockPush = jest.fn();
const mockRefresh = jest.fn();

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, refresh: mockRefresh }),
  usePathname: () => '/',
}));

jest.mock('next-themes', () => ({
  useTheme: () => ({ theme: 'system', setTheme: jest.fn() }),
}));

jest.mock('@/lib/version_check', () => ({
  checkForUpdates: jest.fn().mockResolvedValue(2),
  UpdateStatus: { HAS_UPDATE: 0, NO_UPDATE: 1, FETCH_FAILED: 2 },
}));

jest.mock('@/components/SeasonalEffects', () => ({
  SeasonalEffects: () => null,
}));

jest.mock('@/components/VersionPanel', () => ({
  VersionPanel: () => null,
}));

function clearCookies() {
  for (const part of document.cookie.split(';')) {
    const name = part.split('=')[0].trim();
    if (name) {
      document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
    }
  }
}

describe('UserMenu admin setup visibility and cookie fallback', () => {
  beforeEach(() => {
    clearCookies();
    localStorage.clear();
    sessionStorage.clear();
    mockPush.mockClear();
    mockRefresh.mockClear();
  });

  afterEach(() => {
    cleanup();
    clearCookies();
  });

  it('falls back to auth cookie when auth-user is absent and handles compact semicolons', () => {
    const authPayload = encodeURIComponent(
      JSON.stringify({
        username: 'admin',
        role: 'owner',
        timestamp: 1700000000000,
        signature: 'secret-signature-ignored-on-client',
      }),
    );
    document.cookie = `foo=bar;path=/`;
    document.cookie = `auth=${authPayload};path=/`;

    const parsed = getAuthInfoFromBrowserCookie();
    expect(parsed).toEqual({
      username: 'admin',
      role: 'owner',
      timestamp: 1700000000000,
      disableYellowFilter: undefined,
    });
    expect(parsed).not.toHaveProperty('signature');
  });

  it.each(['owner', 'admin'])(
    'shows admin panel and settings shortcut for %s from server-hydrated SiteProvider even without cookies',
    async (role) => {
      await act(async () => {
        render(
          <SiteProvider
            siteName='MoonTV'
            initialAuthInfo={{ username: 'admin', role }}
          >
            <SeasonalEffectsProvider
              initialConfig={{
                enabled: true,
                festivalsEnabled: true,
                festivalMode: 'auto',
                festivalScope: 'all',
                uiDecorationLevel: 'standard',
              }}
            >
              <UserMenu />
            </SeasonalEffectsProvider>
          </SiteProvider>,
        );
      });

      fireEvent.click(screen.getByRole('button', { name: 'User Menu' }));
      expect(
        screen.getByRole('menuitem', { name: '管理面板' }),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole('menuitem', { name: '设置' }));
      const shortcutBtn = screen.getByRole('button', { name: '管理面板设置' });
      expect(shortcutBtn).toBeInTheDocument();

      fireEvent.click(shortcutBtn);
      expect(mockPush).toHaveBeenCalledWith('/admin');
    },
  );

  it('hides admin panel and settings shortcut for regular users', async () => {
    await act(async () => {
      render(
        <SiteProvider
          siteName='MoonTV'
          initialAuthInfo={{ username: 'viewer', role: 'user' }}
        >
          <SeasonalEffectsProvider
            initialConfig={{
              enabled: true,
              festivalsEnabled: true,
              festivalMode: 'auto',
              festivalScope: 'all',
              uiDecorationLevel: 'standard',
            }}
          >
            <UserMenu />
          </SeasonalEffectsProvider>
        </SiteProvider>,
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'User Menu' }));
    expect(
      screen.queryByRole('menuitem', { name: '管理面板' }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('menuitem', { name: '设置' }));
    expect(
      screen.queryByRole('button', { name: '管理面板设置' }),
    ).not.toBeInTheDocument();
  });
});
