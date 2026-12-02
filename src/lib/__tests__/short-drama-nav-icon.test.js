/* global jest, test, expect, beforeEach */
import { render, screen } from '@testing-library/react';

import MobileBottomNav from '@/components/MobileBottomNav';
import Sidebar from '@/components/Sidebar';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/short-drama',
}));
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ children, ...props }) => <a {...props}>{children}</a>,
}));
jest.mock('@/components/LanguageProvider', () => ({
  useLanguage: () => ({ convert: (label) => label }),
}));
jest.mock('@/components/SiteProvider', () => ({
  useSite: () => ({ siteName: 'LunaTV' }),
}));

beforeEach(() => {
  localStorage.clear();
  delete window.__sidebarCollapsed;
});

test.each(['/short-drama', '/douban?type=movie'])(
  'desktop and mobile distinguish short drama from movies when active=%s',
  (activePath) => {
    render(
      <>
        <Sidebar activePath={activePath} />
        <MobileBottomNav activePath={activePath} />
      </>,
    );
    const dramas = screen.getAllByRole('link', { name: '短劇' });
    const movies = screen.getAllByRole('link', { name: '电影' });
    expect(dramas).toHaveLength(2);
    expect(movies).toHaveLength(2);
    for (let index = 0; index < dramas.length; index += 1) {
      const drama = dramas[index].querySelector('svg');
      const movie = movies[index].querySelector('svg');
      expect(drama.innerHTML).not.toBe(movie.innerHTML);
      expect(movie).toHaveClass('lucide-clapperboard');
      expect(drama).toHaveAttribute('data-icon', 'short-drama');
      expect(drama).toHaveAttribute('viewBox', '0 0 24 24');
      expect(drama).toHaveAttribute('stroke', 'currentColor');
      expect(drama).toHaveAttribute('aria-hidden', 'true');
      expect(drama).toHaveAttribute('focusable', 'false');
      const size = index === 0 ? '4.5' : '5';
      expect(drama).toHaveClass(`h-${size}`, `w-${size}`);
      expect(dramas[index]).toHaveAttribute('href', '/short-drama');
      const screenShape = drama.querySelector('rect');
      expect(Number(screenShape.getAttribute('height'))).toBeGreaterThan(
        Number(screenShape.getAttribute('width')),
      );
      expect(drama.querySelector('path')).not.toBeNull();
    }
    expect(dramas[0].querySelector('svg').innerHTML).toBe(
      dramas[1].querySelector('svg').innerHTML,
    );
  },
);
