import { NextResponse } from 'next/server';

import { getConfig } from '@/lib/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic'; // Disable Next.js caching

const DEFAULT_SEASONAL_EFFECTS = {
  enabled: false,
  season: 'auto' as const,
  intensity: 'normal' as const,
  festivalsEnabled: true,
  festivalMode: 'auto' as const,
  festivalScope: 'all' as const,
  uiDecorationLevel: 'standard' as const,
};

// Public endpoint - no auth required
// Returns seasonal effects config for all users
export async function GET() {
  try {
    const config = await getConfig();

    const seasonalEffects = {
      ...DEFAULT_SEASONAL_EFFECTS,
      ...(config.SiteConfig.SeasonalEffects || {}),
    };

    return NextResponse.json(seasonalEffects, {
      headers: {
        'Cache-Control': 'no-store, no-cache, must-revalidate',
      },
    });
  } catch (error) {
    console.error('获取季节特效配置失败:', error);
    return NextResponse.json(DEFAULT_SEASONAL_EFFECTS);
  }
}
