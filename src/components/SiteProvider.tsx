'use client';

import { createContext, ReactNode, useContext } from 'react';

export interface SiteAuthInfo {
  username: string;
  role: 'owner' | 'admin' | 'user';
}

const SiteContext = createContext<{
  siteName: string;
  announcement?: string;
  initialAuthInfo?: SiteAuthInfo | null;
}>({
  // 默认值
  siteName: 'MoonTV',
  announcement: undefined,
  initialAuthInfo: null,
});

export const useSite = () => useContext(SiteContext);

export function SiteProvider({
  children,
  siteName,
  announcement,
  initialAuthInfo = null,
}: {
  children: ReactNode;
  siteName: string;
  announcement?: string;
  initialAuthInfo?: SiteAuthInfo | null;
}) {
  return (
    <SiteContext.Provider value={{ siteName, announcement, initialAuthInfo }}>
      {children}
    </SiteContext.Provider>
  );
}
