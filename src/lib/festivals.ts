export type FestivalId =
  | 'christmas'
  | 'spring-festival'
  | 'lantern-festival'
  | 'mid-autumn'
  | 'dragon-boat'
  | 'qixi'
  | 'halloween'
  | 'valentines'
  | 'new-year';

export type FestivalMode = 'auto' | FestivalId | 'off';
export type FestivalScope = 'all' | 'chinese' | 'western';
export type UiDecorationLevel = 'subtle' | 'standard' | 'festive';
export type FestivalCulture = 'chinese' | 'western' | 'global';

export interface GregorianDateParts {
  year: number;
  month: number;
  day: number;
}

export interface ChineseLunarDate {
  month: number;
  day: number;
  isLeap: boolean;
}

export interface FestivalDefinition {
  id: FestivalId;
  culture: FestivalCulture;
  emoji: string;
  label: string;
  shortLabel: string;
  windowLabel: string;
  priority: number;
  /** Optional pairing with underlying seasonal physics canvas */
  layersWinterSnow?: boolean;
  matches: (gregorian: GregorianDateParts, lunar: ChineseLunarDate) => boolean;
}

const ASIA_SHANGHAI_TZ = 'Asia/Shanghai';

function inMonthDayWindow(
  month: number,
  day: number,
  startMonth: number,
  startDay: number,
  endMonth: number,
  endDay: number,
): boolean {
  const current = month * 100 + day;
  const start = startMonth * 100 + startDay;
  const end = endMonth * 100 + endDay;
  if (start <= end) {
    return current >= start && current <= end;
  }
  return current >= start || current <= end;
}

function inLunarWindow(
  lunar: ChineseLunarDate,
  startMonth: number,
  startDay: number,
  endMonth: number,
  endDay: number,
): boolean {
  if (lunar.isLeap || lunar.month < 1 || lunar.day < 1) {
    return false;
  }
  return inMonthDayWindow(
    lunar.month,
    lunar.day,
    startMonth,
    startDay,
    endMonth,
    endDay,
  );
}

export const FESTIVALS: readonly FestivalDefinition[] = [
  {
    id: 'spring-festival',
    culture: 'chinese',
    emoji: '🧧',
    label: '春节 · 贺岁宫灯与福字挂饰',
    shortLabel: '春节贺岁',
    windowLabel: '农历腊月廿三 – 正月初七',
    priority: 100,
    matches: (_g, lunar) => inLunarWindow(lunar, 12, 23, 1, 7),
  },
  {
    id: 'christmas',
    culture: 'western',
    emoji: '🎄',
    label: '圣诞节 · 雪松冬青与冰晶灯串',
    shortLabel: '圣诞限定',
    windowLabel: '12月15日 – 12月26日',
    priority: 95,
    layersWinterSnow: true,
    matches: (g) => inMonthDayWindow(g.month, g.day, 12, 15, 12, 26),
  },
  {
    id: 'lantern-festival',
    culture: 'chinese',
    emoji: '🏮',
    label: '元宵节 · 莲花宝灯与孔明灯',
    shortLabel: '上元灯节',
    windowLabel: '农历正月十三 – 正月十六',
    priority: 90,
    matches: (_g, lunar) => inLunarWindow(lunar, 1, 13, 1, 16),
  },
  {
    id: 'mid-autumn',
    culture: 'chinese',
    emoji: '🥮',
    label: '中秋节 · 玉兔明月与金桂祥云',
    shortLabel: '中秋月圆',
    windowLabel: '农历八月十二 – 八月十六',
    priority: 90,
    matches: (_g, lunar) => inLunarWindow(lunar, 8, 12, 8, 16),
  },
  {
    id: 'new-year',
    culture: 'global',
    emoji: '🎆',
    label: '元旦新年 · 香槟烟花与鎏金星辉',
    shortLabel: '新年限定',
    windowLabel: '12月30日 – 1月2日',
    priority: 90,
    matches: (g) => inMonthDayWindow(g.month, g.day, 12, 30, 1, 2),
  },
  {
    id: 'halloween',
    culture: 'western',
    emoji: '🎃',
    label: '万圣夜 · 午夜女巫与幽光银网',
    shortLabel: '万圣魅夜',
    windowLabel: '10月25日 – 11月1日',
    priority: 85,
    matches: (g) => inMonthDayWindow(g.month, g.day, 10, 25, 11, 1),
  },
  {
    id: 'dragon-boat',
    culture: 'chinese',
    emoji: '🐉',
    label: '端午节 · 翠竹五彩丝与翡翠香囊',
    shortLabel: '端午安康',
    windowLabel: '农历五月初三 – 五月初六',
    priority: 80,
    matches: (_g, lunar) => inLunarWindow(lunar, 5, 3, 5, 6),
  },
  {
    id: 'qixi',
    culture: 'chinese',
    emoji: '🌌',
    label: '七夕节 · 银河星云与双鹊流光',
    shortLabel: '七夕星河',
    windowLabel: '农历七月初五 – 七月初八',
    priority: 75,
    matches: (_g, lunar) => inLunarWindow(lunar, 7, 5, 7, 8),
  },
  {
    id: 'valentines',
    culture: 'western',
    emoji: '💘',
    label: '情人节 · 绯红缎带与玫瑰晶心',
    shortLabel: '浪漫告白',
    windowLabel: '2月12日 – 2月15日',
    priority: 70,
    matches: (g) => inMonthDayWindow(g.month, g.day, 2, 12, 2, 15),
  },
] as const;

export const FESTIVAL_IDS: readonly FestivalId[] = FESTIVALS.map((f) => f.id);

export const FESTIVAL_BY_ID: Record<FestivalId, FestivalDefinition> =
  Object.fromEntries(FESTIVALS.map((f) => [f.id, f])) as Record<
    FestivalId,
    FestivalDefinition
  >;

export function isFestivalId(value: unknown): value is FestivalId {
  return (
    typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(FESTIVAL_BY_ID, value)
  );
}

export function isFestivalMode(value: unknown): value is FestivalMode {
  return value === 'auto' || value === 'off' || isFestivalId(value);
}

export function isFestivalScope(value: unknown): value is FestivalScope {
  return value === 'all' || value === 'chinese' || value === 'western';
}

export function isUiDecorationLevel(
  value: unknown,
): value is UiDecorationLevel {
  return value === 'subtle' || value === 'standard' || value === 'festive';
}

export function getShanghaiGregorianParts(
  date: Date = new Date(),
): GregorianDateParts {
  try {
    const formatter = new Intl.DateTimeFormat('en-CA', {
      timeZone: ASIA_SHANGHAI_TZ,
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
    });
    const parts = formatter.formatToParts(date);
    const year = Number(parts.find((p) => p.type === 'year')?.value);
    const month = Number(parts.find((p) => p.type === 'month')?.value);
    const day = Number(parts.find((p) => p.type === 'day')?.value);
    if (
      Number.isFinite(year) &&
      Number.isFinite(month) &&
      Number.isFinite(day)
    ) {
      return { year, month, day };
    }
  } catch {
    // Fall back to fixed UTC+8 calculation if ICU timezone fails
  }

  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
  };
}

export function getChineseLunarDate(date: Date = new Date()): ChineseLunarDate {
  try {
    const enParts = new Intl.DateTimeFormat('en-u-ca-chinese', {
      timeZone: ASIA_SHANGHAI_TZ,
      month: 'numeric',
      day: 'numeric',
    }).formatToParts(date);

    const zhParts = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      timeZone: ASIA_SHANGHAI_TZ,
      month: 'long',
      day: 'numeric',
    }).formatToParts(date);

    const enMonthRaw = enParts.find((p) => p.type === 'month')?.value ?? '';
    const enDayRaw = enParts.find((p) => p.type === 'day')?.value ?? '';
    const zhMonthRaw = zhParts.find((p) => p.type === 'month')?.value ?? '';

    const monthMatch = enMonthRaw.match(/(\d+)/);
    const month = monthMatch ? Number(monthMatch[1]) : 0;
    const day = Number(enDayRaw);
    const isLeap =
      /[a-z*]/i.test(enMonthRaw.replace(/\d+/g, '').trim()) ||
      /[闰閏]/.test(zhMonthRaw);

    if (
      Number.isFinite(month) &&
      month >= 1 &&
      month <= 12 &&
      Number.isFinite(day) &&
      day >= 1 &&
      day <= 30
    ) {
      return { month, day, isLeap };
    }
  } catch {
    // Ignore when Chinese ICU calendar is unavailable
  }

  return { month: 0, day: 0, isLeap: false };
}

function matchesScope(culture: FestivalCulture, scope: FestivalScope): boolean {
  if (scope === 'all' || culture === 'global') {
    return true;
  }
  return culture === scope;
}

export interface ResolveFestivalOptions {
  date?: Date;
  enabled?: boolean;
  festivalsEnabled?: boolean;
  mode?: FestivalMode;
  scope?: FestivalScope;
  previewOverride?: string | null;
}

export function resolveActiveFestival(
  options: ResolveFestivalOptions = {},
): FestivalDefinition | null {
  const {
    date = new Date(),
    enabled = true,
    festivalsEnabled = true,
    mode = 'auto',
    scope = 'all',
    previewOverride = null,
  } = options;

  if (previewOverride === 'off') {
    return null;
  }
  if (previewOverride && isFestivalId(previewOverride)) {
    return FESTIVAL_BY_ID[previewOverride];
  }

  if (!enabled || !festivalsEnabled || mode === 'off') {
    return null;
  }

  if (mode !== 'auto' && isFestivalId(mode)) {
    return FESTIVAL_BY_ID[mode];
  }

  const gregorian = getShanghaiGregorianParts(date);
  const lunar = getChineseLunarDate(date);

  let winner: FestivalDefinition | null = null;
  for (const festival of FESTIVALS) {
    if (!matchesScope(festival.culture, scope)) {
      continue;
    }
    if (!festival.matches(gregorian, lunar)) {
      continue;
    }
    if (!winner || festival.priority > winner.priority) {
      winner = festival;
    }
  }
  return winner;
}

export function getEffectiveNewYearYear(date: Date = new Date()): number {
  const { year, month } = getShanghaiGregorianParts(date);
  return month === 12 ? year + 1 : year;
}
