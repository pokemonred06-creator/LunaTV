'use client';

import { useEffect, useState } from 'react';

import { isForcedMobile } from '@/lib/utils';

/** Match PageLayout's forced-mobile override and its CSS md breakpoint. */
function readMobileUi(): boolean {
  if (typeof window === 'undefined') return false;

  let forced = false;
  try {
    forced = isForcedMobile();
  } catch {
    // Storage may be unavailable in private/embedded browsers. Keep the URL
    // and cookie overrides usable instead of breaking the player on mount.
    forced = new URLSearchParams(window.location.search).get('mobile') === '1';
    try {
      forced = forced || /mobile=1/.test(document.cookie);
    } catch {
      // A blocked cookie store does not change the viewport-based layout.
    }
  }

  const width = window.innerWidth;
  return forced || (Number.isFinite(width) && width > 0 && width < 768);
}

/** UI eligibility, not physical-device detection; desktop touch/UA is inert. */
export function useMobileUi(): boolean {
  // Match SSR and the first hydration render before reading browser overrides.
  const [mobileUi, setMobileUi] = useState(false);

  useEffect(() => {
    const update = () => setMobileUi(readMobileUi());
    update();
    window.addEventListener('resize', update);
    window.addEventListener('storage', update);
    window.addEventListener('popstate', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('storage', update);
      window.removeEventListener('popstate', update);
    };
  }, []);

  return mobileUi;
}
