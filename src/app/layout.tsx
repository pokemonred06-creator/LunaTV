import type { Metadata, Viewport } from 'next';

// import { Inter } from 'next/font/google';
import './globals.css';

import { getAuthSession } from '@/lib/auth/server';
import { isOwnerUsername } from '@/lib/auth/shared';
import { getConfig } from '@/lib/config';
import { resolveActiveFestival } from '@/lib/festivals';

import { DebugConsole } from '../components/DebugConsole';
import { GlobalErrorIndicator } from '../components/GlobalErrorIndicator';
import { LanguageProvider } from '../components/LanguageProvider';
import {
  SeasonalEffectsInitialConfig,
  SeasonalEffectsProvider,
} from '../components/SeasonalEffectsProvider';
import { type SiteAuthInfo, SiteProvider } from '../components/SiteProvider';
import { ThemeProvider } from '../components/ThemeProvider';

// const inter = Inter({ subsets: ['latin'] });
export const dynamic = 'force-dynamic';

// 动态生成 metadata，支持配置更新后的标题变化
export async function generateMetadata(): Promise<Metadata> {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';
  const config = await getConfig();
  let siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'MoonTV';
  if (storageType !== 'localstorage') {
    siteName = config.SiteConfig.SiteName;
  }

  return {
    title: siteName,
    description: '影视聚合',
    manifest: '/manifest.json',
  };
}

export const viewport: Viewport = {
  viewportFit: 'cover',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const storageType = process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage';

  let siteName = process.env.NEXT_PUBLIC_SITE_NAME || 'MoonTV';
  let announcement = process.env.ANNOUNCEMENT || '';

  let doubanProxyType = process.env.NEXT_PUBLIC_DOUBAN_PROXY_TYPE || 'direct';
  let doubanProxy = process.env.NEXT_PUBLIC_DOUBAN_PROXY || '';
  let doubanImageProxyType =
    process.env.NEXT_PUBLIC_DOUBAN_IMAGE_PROXY_TYPE || 'cmliussss-cdn-tencent';
  let doubanImageProxy = process.env.NEXT_PUBLIC_DOUBAN_IMAGE_PROXY || '';
  let disableYellowFilter =
    process.env.NEXT_PUBLIC_DISABLE_YELLOW_FILTER === 'true';
  let fluidSearch = process.env.NEXT_PUBLIC_FLUID_SEARCH !== 'false';
  let seasonalEffects: SeasonalEffectsInitialConfig = {
    enabled: false,
    season: 'auto',
    intensity: 'normal',
    festivalsEnabled: true,
    festivalMode: 'auto',
    festivalScope: 'all',
    uiDecorationLevel: 'standard',
  };
  let customCategories = [] as {
    name: string;
    type: 'movie' | 'tv';
    query: string;
  }[];
  let configuredUsers: {
    username: string;
    role?: 'owner' | 'admin' | 'user';
    banned?: boolean;
  }[] = [];
  if (storageType !== 'localstorage') {
    const config = await getConfig();
    siteName = config.SiteConfig.SiteName;
    announcement =
      config.SiteConfig.Announcement || process.env.ANNOUNCEMENT || '';
    if (announcement.includes('本网站仅提供影视信息搜索服务')) {
      announcement = process.env.ANNOUNCEMENT || '';
    }

    doubanProxyType = config.SiteConfig.DoubanProxyType;
    doubanProxy = config.SiteConfig.DoubanProxy;
    doubanImageProxyType = config.SiteConfig.DoubanImageProxyType;
    doubanImageProxy = config.SiteConfig.DoubanImageProxy;
    disableYellowFilter = config.SiteConfig.DisableYellowFilter;
    configuredUsers = config.UserConfig?.Users || [];
    customCategories = config.CustomCategories.filter(
      (category) => !category.disabled,
    ).map((category) => ({
      name: category.name || '',
      type: category.type,
      query: category.query,
    }));
    fluidSearch = config.SiteConfig.FluidSearch;
    if (config.SiteConfig.SeasonalEffects) {
      seasonalEffects = {
        ...seasonalEffects,
        ...config.SiteConfig.SeasonalEffects,
      };
    }
  }

  let initialAuthInfo: SiteAuthInfo | null = null;
  try {
    const session = await getAuthSession();
    if (session?.username) {
      const matchedUser = configuredUsers.find(
        (u) => u.username === session.username && !u.banned,
      );
      const role: SiteAuthInfo['role'] = isOwnerUsername(session.username)
        ? 'owner'
        : matchedUser?.role || session.role || 'user';
      initialAuthInfo = {
        username: session.username,
        role,
      };
    }
  } catch {
    initialAuthInfo = null;
  }

  const initialFestival = resolveActiveFestival({
    enabled: seasonalEffects.enabled,
    festivalsEnabled: seasonalEffects.festivalsEnabled,
    mode: seasonalEffects.festivalMode,
    scope: seasonalEffects.festivalScope,
  });

  // 将运行时配置注入到全局 window 对象，供客户端在运行时读取
  const runtimeConfig = {
    STORAGE_TYPE: process.env.NEXT_PUBLIC_STORAGE_TYPE || 'localstorage',
    DOUBAN_PROXY_TYPE: doubanProxyType,
    DOUBAN_PROXY: doubanProxy,
    DOUBAN_IMAGE_PROXY_TYPE: doubanImageProxyType,
    DOUBAN_IMAGE_PROXY: doubanImageProxy,
    DISABLE_YELLOW_FILTER: disableYellowFilter,
    CUSTOM_CATEGORIES: customCategories,
    FLUID_SEARCH: fluidSearch,
  };

  return (
    <html
      lang='zh-CN'
      data-festival={initialFestival?.id}
      data-decoration-level={
        initialFestival ? seasonalEffects.uiDecorationLevel : undefined
      }
      suppressHydrationWarning
    >
      <head>
        <meta
          name='viewport'
          content='width=device-width, initial-scale=1.0, viewport-fit=cover'
        />
        <link rel='apple-touch-icon' href='/icons/icon-192x192.png' />
        {/* 将配置序列化后直接写入脚本，浏览器端可通过 window.RUNTIME_CONFIG 获取 */}
        {}
        <script
          dangerouslySetInnerHTML={{
            __html: `window.RUNTIME_CONFIG = ${JSON.stringify(runtimeConfig)};`,
          }}
        />
        <style
          dangerouslySetInnerHTML={{
            __html: `
            @keyframes scrollY {
              0% { transform: translateY(0); }
              100% { transform: translateY(-50%); }
            }
            .animate-scroll-y {
              animation: scrollY 20s linear infinite;
            }
          `,
          }}
        />
      </head>
      <body className='min-h-screen bg-white text-gray-900 dark:bg-black dark:text-gray-200'>
        <ThemeProvider
          attribute='class'
          defaultTheme='system'
          enableSystem
          disableTransitionOnChange
        >
          <LanguageProvider>
            <SeasonalEffectsProvider initialConfig={seasonalEffects}>
              <SiteProvider
                siteName={siteName}
                announcement={announcement}
                initialAuthInfo={initialAuthInfo}
              >
                {children}
                <GlobalErrorIndicator />
                <DebugConsole />
              </SiteProvider>
            </SeasonalEffectsProvider>
          </LanguageProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
