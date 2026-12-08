/* global describe, it, expect */
import {
  getChineseLunarDate,
  getEffectiveNewYearYear,
  getShanghaiGregorianParts,
  resolveActiveFestival,
} from '@/lib/festivals';

describe('festival calendar and resolver', () => {
  it('resolves Gregorian Western & Global festival windows', () => {
    expect(
      resolveActiveFestival({
        date: new Date('2026-12-24T12:00:00+08:00'),
      })?.id,
    ).toBe('christmas');

    expect(
      resolveActiveFestival({
        date: new Date('2026-10-31T20:00:00+08:00'),
      })?.id,
    ).toBe('halloween');

    expect(
      resolveActiveFestival({
        date: new Date('2026-12-31T23:30:00+08:00'),
      })?.id,
    ).toBe('new-year');

    expect(
      resolveActiveFestival({
        date: new Date('2027-01-01T10:00:00+08:00'),
      })?.id,
    ).toBe('new-year');

    expect(
      resolveActiveFestival({
        date: new Date('2026-04-10T12:00:00+08:00'),
      }),
    ).toBeNull();
  });

  it('resolves exact Chinese lunisolar festivals across years', () => {
    expect(
      resolveActiveFestival({
        date: new Date('2026-02-17T12:00:00+08:00'),
      })?.id,
    ).toBe('spring-festival');

    expect(
      resolveActiveFestival({
        date: new Date('2026-03-03T12:00:00+08:00'),
      })?.id,
    ).toBe('lantern-festival');

    expect(
      resolveActiveFestival({
        date: new Date('2026-06-19T12:00:00+08:00'),
      })?.id,
    ).toBe('dragon-boat');

    expect(
      resolveActiveFestival({
        date: new Date('2026-08-19T12:00:00+08:00'),
      })?.id,
    ).toBe('qixi');

    expect(
      resolveActiveFestival({
        date: new Date('2026-09-25T12:00:00+08:00'),
      })?.id,
    ).toBe('mid-autumn');
  });

  it('skips Chinese leap months properly', () => {
    const leapDate = new Date('2025-07-26T12:00:00+08:00');
    const lunar = getChineseLunarDate(leapDate);
    expect(lunar.month).toBe(6);
    expect(lunar.isLeap).toBe(true);
    expect(resolveActiveFestival({ date: leapDate })).toBeNull();
  });

  it('prioritizes Spring Festival over Valentine’s Day when dates overlap, and obeys scope', () => {
    // 2026-02-14 is Lunar Dec 27 (腊月廿七)
    const overlapDate = new Date('2026-02-14T12:00:00+08:00');
    expect(resolveActiveFestival({ date: overlapDate })?.id).toBe(
      'spring-festival',
    );
    expect(
      resolveActiveFestival({ date: overlapDate, scope: 'western' })?.id,
    ).toBe('valentines');

    // In 2027 CNY is Feb 6, so Feb 14 is Lunar Jan 9 -> Valentine's wins
    expect(
      resolveActiveFestival({
        date: new Date('2027-02-14T12:00:00+08:00'),
      })?.id,
    ).toBe('valentines');

    // Scope filtering
    expect(
      resolveActiveFestival({
        date: new Date('2026-12-24T12:00:00+08:00'),
        scope: 'chinese',
      }),
    ).toBeNull();
  });

  it('handles previewOverride, disabled flags, and incoming New Year number', () => {
    expect(
      resolveActiveFestival({
        enabled: false,
        previewOverride: 'christmas',
      })?.id,
    ).toBe('christmas');

    expect(
      resolveActiveFestival({
        enabled: true,
        mode: 'christmas',
        previewOverride: 'off',
      }),
    ).toBeNull();

    expect(
      resolveActiveFestival({
        date: new Date('2026-12-24T12:00:00+08:00'),
        enabled: true,
        festivalsEnabled: false,
      }),
    ).toBeNull();

    expect(
      getShanghaiGregorianParts(new Date('2026-12-31T23:00:00+08:00')),
    ).toEqual({ year: 2026, month: 12, day: 31 });

    expect(getEffectiveNewYearYear(new Date('2026-12-31T12:00:00+08:00'))).toBe(
      2027,
    );
    expect(getEffectiveNewYearYear(new Date('2027-01-01T12:00:00+08:00'))).toBe(
      2027,
    );
  });
});
