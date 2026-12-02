/* global jest, test, expect, afterEach */
import { cleanup, render } from '@testing-library/react';
import React from 'react';

import PageLayout from '@/components/PageLayout';
jest.mock('@/components/MobileHeader', () => () => null);
jest.mock('@/components/MobileBottomNav', () => () => null);
jest.mock('@/components/Sidebar', () => () => null);
jest.mock('@/components/BackButton', () => ({ BackButton: () => null }));
jest.mock('@/components/LanguageToggle', () => ({
  LanguageToggle: () => null,
}));
jest.mock('@/components/ThemeToggle', () => ({ ThemeToggle: () => null }));
jest.mock('@/components/UserMenu', () => ({ UserMenu: () => null }));
afterEach(() => {
  cleanup();
  localStorage.clear();
});
test.each([382, 594, 669, 385])(
  'Duo viewport %spx reserves mobile navigation and safe-area space',
  (width) => {
    Object.defineProperty(window, 'innerWidth', {
      configurable: true,
      value: width,
    });
    const { container } = render(
      <PageLayout activePath='/play'>
        <div>episode</div>
      </PageLayout>,
    );
    const main = container.querySelector('main');
    expect(main.style.paddingBottom).toContain('env(safe-area-inset-bottom');
    expect(main.style.marginTop).toContain('env(safe-area-inset-top');
  },
);
test('Duo unfolded landscape retains the desktop layout unless explicitly forced', () => {
  Object.defineProperty(window, 'innerWidth', {
    configurable: true,
    value: 951,
  });
  const { container } = render(
    <PageLayout>
      <div>catalogue</div>
    </PageLayout>,
  );
  expect(container.querySelector('main').style.paddingBottom).toBe('0px');
});
