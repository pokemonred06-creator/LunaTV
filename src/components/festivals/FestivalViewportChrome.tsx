'use client';

import Image from 'next/image';
import React from 'react';

import { useOptionalSeasonalEffects } from '@/components/SeasonalEffectsProvider';

interface FestivalViewportChromeProps {
  belowMobileHeader?: boolean;
}

const TopHairline: React.FC<{ gradient: string; heightClass?: string }> = ({
  gradient,
  heightClass = 'h-[2px]',
}) => (
  <div className={`${heightClass} w-full`} style={{ background: gradient }} />
);

export const FestivalViewportChrome: React.FC<FestivalViewportChromeProps> = ({
  belowMobileHeader = false,
}) => {
  const seasonal = useOptionalSeasonalEffects();
  if (
    !seasonal?.mounted ||
    !seasonal.activeFestival ||
    seasonal.decorationLevel === 'subtle'
  ) {
    return null;
  }

  const id = seasonal.activeFestival.id;
  const isFestive = seasonal.decorationLevel === 'festive';
  const topPositionClass = belowMobileHeader
    ? 'top-[calc(48px+env(safe-area-inset-top,0px))] md:top-0'
    : 'top-0';
  const leftOffset = seasonal.isPlayerRoute ? 'left-16' : 'left-5';
  const lanternLeftOffset = seasonal.isPlayerRoute ? 'left-20' : 'left-12';

  if (id === 'christmas') {
    const bulbs = [
      {
        cx: 72,
        cy: 8,
        grad: 'xmasBulbGold',
        core: '#fef08a',
        cls: 'festival-twinkle-a',
      },
      {
        cx: 158,
        cy: 10,
        grad: 'xmasBulbRuby',
        core: '#fca5a5',
        cls: 'festival-twinkle-b',
      },
      {
        cx: 225,
        cy: 4.5,
        grad: 'xmasBulbEmerald',
        core: '#6ee7b7',
        cls: 'festival-twinkle-a',
      },
      {
        cx: 308,
        cy: 9.5,
        grad: 'xmasBulbGold',
        core: '#fef08a',
        cls: 'festival-twinkle-b',
      },
      {
        cx: 388,
        cy: 8.5,
        grad: 'xmasBulbFrost',
        core: '#f0f9ff',
        cls: 'festival-twinkle-a',
      },
      {
        cx: 450,
        cy: 4.5,
        grad: 'xmasBulbRuby',
        core: '#fca5a5',
        cls: 'festival-twinkle-b',
      },
      {
        cx: 524,
        cy: 9.5,
        grad: 'xmasBulbEmerald',
        core: '#6ee7b7',
        cls: 'festival-twinkle-a',
      },
      {
        cx: 606,
        cy: 10,
        grad: 'xmasBulbGold',
        core: '#fef08a',
        cls: 'festival-twinkle-b',
      },
      {
        cx: 675,
        cy: 4.5,
        grad: 'xmasBulbFrost',
        core: '#f0f9ff',
        cls: 'festival-twinkle-a',
      },
      {
        cx: 756,
        cy: 9.5,
        grad: 'xmasBulbRuby',
        core: '#fca5a5',
        cls: 'festival-twinkle-b',
      },
      {
        cx: 836,
        cy: 8,
        grad: 'xmasBulbGold',
        core: '#fef08a',
        cls: 'festival-twinkle-a',
      },
    ];
    return (
      <>
        <div
          aria-hidden='true'
          className={`pointer-events-none select-none absolute ${topPositionClass} left-0 right-0 z-20 h-7 overflow-hidden`}
        >
          <svg
            viewBox='0 0 900 28'
            width='100%'
            height='28'
            preserveAspectRatio='none'
            fill='none'
          >
            <defs>
              <radialGradient id='xmasBulbGold' cx='50%' cy='50%' r='50%'>
                <stop offset='0%' stopColor='#fef08a' stopOpacity='0.95' />
                <stop offset='50%' stopColor='#f59e0b' stopOpacity='0.45' />
                <stop offset='100%' stopColor='#f59e0b' stopOpacity='0' />
              </radialGradient>
              <radialGradient id='xmasBulbRuby' cx='50%' cy='50%' r='50%'>
                <stop offset='0%' stopColor='#fca5a5' stopOpacity='0.95' />
                <stop offset='50%' stopColor='#ef4444' stopOpacity='0.45' />
                <stop offset='100%' stopColor='#ef4444' stopOpacity='0' />
              </radialGradient>
              <radialGradient id='xmasBulbEmerald' cx='50%' cy='50%' r='50%'>
                <stop offset='0%' stopColor='#6ee7b7' stopOpacity='0.95' />
                <stop offset='50%' stopColor='#10b981' stopOpacity='0.42' />
                <stop offset='100%' stopColor='#10b981' stopOpacity='0' />
              </radialGradient>
              <radialGradient id='xmasBulbFrost' cx='50%' cy='50%' r='50%'>
                <stop offset='0%' stopColor='#ffffff' stopOpacity='0.95' />
                <stop offset='50%' stopColor='#bae6fd' stopOpacity='0.45' />
                <stop offset='100%' stopColor='#bae6fd' stopOpacity='0' />
              </radialGradient>
            </defs>
            <path
              d='M0 2 Q112 15 225 4 Q338 15 450 4 Q562 15 675 4 Q788 15 900 2'
              stroke='#f59e0b'
              strokeOpacity='0.48'
              strokeWidth='1.1'
            />
            {bulbs.map((b, i) => (
              <g key={i} className={b.cls}>
                <circle
                  cx={b.cx}
                  cy={b.cy}
                  r={isFestive ? 9.5 : 7.5}
                  fill={`url(#${b.grad})`}
                />
                <circle cx={b.cx} cy={b.cy} r='2.3' fill={b.core} />
              </g>
            ))}
          </svg>
        </div>
        <div
          aria-hidden='true'
          className='hidden lg:block pointer-events-none select-none fixed bottom-3 right-3 z-20 opacity-45 dark:opacity-55'
        >
          <svg width='68' height='68' viewBox='0 0 68 68' fill='none'>
            <path
              d='M34 6 V62 M6 34 H62 M14 14 L54 54 M54 14 L14 54 M34 15 L29 10 M34 15 L39 10 M34 53 L29 58 M34 53 L39 58 M15 34 L10 29 M15 34 L10 39 M53 34 L58 29 M53 34 L58 39'
              stroke='#bae6fd'
              strokeWidth='1.2'
              strokeLinecap='round'
            />
            <circle cx='34' cy='34' r='3' fill='#fef08a' opacity='0.8' />
          </svg>
        </div>
      </>
    );
  }

  if (id === 'spring-festival') {
    return (
      <>
        <div
          aria-hidden='true'
          className={`pointer-events-none select-none absolute ${topPositionClass} left-0 right-0 z-20`}
        >
          <TopHairline
            heightClass='h-[3px]'
            gradient='linear-gradient(90deg, rgba(220,38,38,0.3), rgba(251,191,36,0.92) 50%, rgba(220,38,38,0.3))'
          />
          <svg
            viewBox='0 0 900 14'
            width='100%'
            height='14'
            preserveAspectRatio='none'
            fill='none'
            className='opacity-65'
          >
            <path
              d='M0 2 H140 V9 H126 V5 H134 M900 2 H760 V9 H774 V5 H766 M420 2 L450 11 L480 2'
              stroke='#fbbf24'
              strokeWidth='1.2'
            />
          </svg>
          <div
            className={`hidden lg:block absolute top-1 ${leftOffset} w-12 festival-sway-l`}
          >
            <div
              className='absolute -inset-2 rounded-full blur-md opacity-60'
              style={{
                background:
                  'radial-gradient(circle, rgba(245,158,11,0.55) 0%, transparent 70%)',
              }}
            />
            <Image
              src='/festivals/cny-lantern-left.webp'
              alt=''
              width={180}
              height={390}
              unoptimized
              priority
              className='relative w-full h-auto drop-shadow-[0_6px_16px_rgba(245,158,11,0.45)]'
            />
          </div>
        </div>
        <div
          aria-hidden='true'
          className='hidden lg:block pointer-events-none select-none fixed bottom-3 right-4 z-20 opacity-55'
        >
          <svg width='86' height='46' viewBox='0 0 86 46' fill='none'>
            <path
              d='M6 38 C16 38 18 28 28 28 C34 28 36 33 42 30 C48 27 46 18 56 18 C66 18 68 27 78 27'
              stroke='#f59e0b'
              strokeWidth='1.4'
              strokeLinecap='round'
            />
            <path
              d='M20 42 C34 42 40 35 54 35 C66 35 72 39 82 39'
              stroke='#dc2626'
              strokeOpacity='0.7'
              strokeWidth='1.2'
              strokeLinecap='round'
            />
          </svg>
        </div>
      </>
    );
  }

  if (id === 'lantern-festival') {
    const miniLanterns = [130, 290, 450, 610, 770];
    return (
      <>
        <div
          aria-hidden='true'
          className={`pointer-events-none select-none absolute ${topPositionClass} left-0 right-0 z-20`}
        >
          <TopHairline gradient='linear-gradient(90deg, rgba(234,88,12,0.22), rgba(251,191,36,0.9) 50%, rgba(234,88,12,0.22))' />
          <svg
            viewBox='0 0 900 28'
            width='100%'
            height='28'
            preserveAspectRatio='none'
            fill='none'
          >
            <path
              d='M0 2 Q225 14 450 3 Q675 14 900 2'
              stroke='#fb923c'
              strokeOpacity='0.45'
              strokeWidth='1.1'
            />
            {miniLanterns.map((cx, idx) => (
              <g
                key={cx}
                className={
                  idx % 2 === 0 ? 'festival-twinkle-a' : 'festival-twinkle-b'
                }
              >
                <ellipse
                  cx={cx}
                  cy='13'
                  rx='7.5'
                  ry='5.5'
                  fill='rgba(251,191,36,0.28)'
                />
                <rect
                  x={cx - 4.2}
                  y='9'
                  width='8.4'
                  height='7.5'
                  rx='3.5'
                  fill='#f97316'
                  stroke='#fde047'
                  strokeWidth='0.8'
                />
                <line
                  x1={cx}
                  y1='16.5'
                  x2={cx}
                  y2='21'
                  stroke='#fbbf24'
                  strokeWidth='0.9'
                />
              </g>
            ))}
          </svg>
          <div
            className={`hidden xl:block absolute top-5 ${lanternLeftOffset} w-20 opacity-90 festival-float`}
          >
            <Image
              src='/festivals/lantern-sky-pair.webp'
              alt=''
              width={160}
              height={119}
              unoptimized
              className='w-full h-auto drop-shadow-[0_6px_14px_rgba(249,115,22,0.42)]'
            />
          </div>
        </div>
        <div
          aria-hidden='true'
          className='hidden md:block pointer-events-none select-none fixed bottom-0 left-0 right-0 h-10 z-10'
          style={{
            background:
              'linear-gradient(to top, rgba(249,115,22,0.14), rgba(251,191,36,0.04) 55%, transparent)',
          }}
        />
      </>
    );
  }

  if (id === 'mid-autumn') {
    return (
      <>
        <div
          aria-hidden='true'
          className={`pointer-events-none select-none absolute ${topPositionClass} left-0 right-0 z-20 overflow-hidden`}
        >
          <TopHairline gradient='linear-gradient(90deg, rgba(79,70,229,0.2), rgba(251,191,36,0.85) 65%, rgba(254,240,138,0.95))' />
          <svg
            viewBox='0 0 900 28'
            width='100%'
            height='28'
            preserveAspectRatio='none'
            fill='none'
          >
            <path
              d='M320 0 Q640 20 900 4'
              stroke='#fbbf24'
              strokeOpacity='0.36'
              strokeWidth='1.1'
            />
            <circle
              cx='590'
              cy='11'
              r='1.7'
              fill='#fde047'
              className='festival-twinkle-a'
            />
            <circle
              cx='745'
              cy='9'
              r='2.1'
              fill='#fef08a'
              className='festival-twinkle-b'
            />
            <circle
              cx='835'
              cy='6'
              r='1.5'
              fill='#a5b4fc'
              className='festival-twinkle-a'
            />
          </svg>
          <div
            className={`hidden lg:block absolute top-3 ${leftOffset} opacity-75`}
          >
            <svg width='52' height='28' viewBox='0 0 52 28' fill='none'>
              <path
                d='M18 4 C11 6 8 15 13 21 C17 25 24 25 27 21 C20 22 15 17 16 11 C17 7 18 5 18 4 Z'
                fill='#fbbf24'
                fillOpacity='0.82'
              />
              <circle cx='34' cy='12' r='1.6' fill='#fde047' />
              <circle cx='40' cy='16' r='1.3' fill='#fef08a' />
              <circle cx='38' cy='9' r='1.2' fill='#fbbf24' />
            </svg>
          </div>
        </div>
        <div
          aria-hidden='true'
          className='hidden lg:block pointer-events-none select-none fixed bottom-3 right-4 z-20 opacity-50'
        >
          <svg width='82' height='40' viewBox='0 0 82 40' fill='none'>
            <path
              d='M8 32 C18 32 22 22 34 22 C41 22 44 26 51 24 C59 22 60 13 70 15 C76 16 78 22 80 24'
              stroke='#fbbf24'
              strokeWidth='1.3'
              strokeLinecap='round'
            />
            <circle cx='66' cy='10' r='2.5' fill='#fde047' opacity='0.7' />
          </svg>
        </div>
      </>
    );
  }

  if (id === 'dragon-boat') {
    const knotXs = [150, 310, 450, 590, 750];
    return (
      <>
        <div
          aria-hidden='true'
          className={`pointer-events-none select-none absolute ${topPositionClass} left-0 right-0 z-20 overflow-hidden`}
        >
          <TopHairline
            heightClass='h-[3px]'
            gradient='linear-gradient(90deg, #10b981 0%, #ef4444 25%, #eab308 50%, #f8fafc 75%, #14b8a6 100%)'
          />
          <svg
            viewBox='0 0 900 14'
            width='100%'
            height='14'
            preserveAspectRatio='none'
            fill='none'
          >
            {knotXs.map((cx, i) => (
              <circle
                key={cx}
                cx={cx}
                cy='6'
                r='2.3'
                fill={
                  i === 0
                    ? '#10b981'
                    : i === 1
                      ? '#ef4444'
                      : i === 2
                        ? '#eab308'
                        : i === 3
                          ? '#94a3b8'
                          : '#14b8a6'
                }
                opacity='0.8'
              />
            ))}
          </svg>
        </div>
        <div
          aria-hidden='true'
          className='hidden md:block pointer-events-none select-none fixed bottom-0 left-0 right-0 z-10 h-10 overflow-hidden opacity-60'
        >
          <svg
            viewBox='0 0 1200 40'
            width='100%'
            height='40'
            preserveAspectRatio='none'
            fill='none'
          >
            <path
              d='M0 24 Q150 12 300 24 T600 24 T900 24 T1200 24 V40 H0 Z'
              fill='rgba(16,185,129,0.1)'
            />
            <path
              d='M0 24 Q150 12 300 24 T600 24 T900 24 T1200 24'
              stroke='#14b8a6'
              strokeOpacity='0.38'
              strokeWidth='1.2'
            />
          </svg>
        </div>
      </>
    );
  }

  if (id === 'qixi') {
    const stars = [
      { cx: 110, cy: 13, color: '#f9a8d4', cls: 'festival-twinkle-a' },
      { cx: 265, cy: 8, color: '#a5b4fc', cls: 'festival-twinkle-b' },
      { cx: 450, cy: 11, color: '#f472b6', cls: 'festival-twinkle-a' },
      { cx: 635, cy: 8, color: '#c4b5fd', cls: 'festival-twinkle-b' },
      { cx: 790, cy: 13, color: '#f9a8d4', cls: 'festival-twinkle-a' },
    ];
    return (
      <div
        aria-hidden='true'
        className={`pointer-events-none select-none absolute ${topPositionClass} left-0 right-0 z-20 overflow-hidden`}
      >
        <TopHairline gradient='linear-gradient(90deg, rgba(99,102,241,0.25), rgba(244,114,182,0.88) 50%, rgba(168,85,247,0.25))' />
        <svg
          viewBox='0 0 900 26'
          width='100%'
          height='26'
          preserveAspectRatio='none'
          fill='none'
        >
          <path
            d='M110 13 Q280 22 450 11 Q620 22 790 13'
            stroke='#f472b6'
            strokeOpacity='0.35'
            strokeDasharray='3 4'
            strokeWidth='1'
          />
          {stars.map((s) => (
            <g
              key={s.cx}
              className={s.cls}
              transform={`translate(${s.cx},${s.cy})`}
            >
              <path
                d='M0 -4 L1 -1 L4 0 L1 1 L0 4 L-1 1 L-4 0 L-1 -1 Z'
                fill={s.color}
              />
            </g>
          ))}
          <path
            d='M432 8 Q440 3 446 8 Q440 6 432 8 M454 8 Q460 3 468 8 Q460 6 454 8'
            fill='#e0e7ff'
            fillOpacity='0.75'
          />
        </svg>
      </div>
    );
  }

  if (id === 'halloween') {
    return (
      <>
        <div
          aria-hidden='true'
          className={`pointer-events-none select-none absolute ${topPositionClass} left-0 right-0 z-20 overflow-hidden`}
        >
          <TopHairline gradient='linear-gradient(90deg, rgba(234,88,12,0.78), rgba(124,58,237,0.78), rgba(234,88,12,0.78))' />
          {!seasonal.isPlayerRoute && (
            <svg
              viewBox='0 0 68 52'
              width='68'
              height='52'
              fill='none'
              className='hidden md:block absolute top-0 left-0 opacity-40'
            >
              <path
                d='M0 0 L54 17 M0 0 L36 38 M0 0 L15 48 M19 6 Q17 15 9 19 M36 12 Q30 26 15 34'
                stroke='#fb923c'
                strokeWidth='1.1'
              />
            </svg>
          )}
          <div className='hidden md:block absolute top-0 right-0'>
            <svg
              viewBox='0 0 72 64'
              width='72'
              height='64'
              fill='none'
              className='opacity-45'
            >
              <path
                d='M72 0 L14 18 M72 0 L34 40 M72 0 L54 50 M52 6 Q54 15 62 19 M34 12 Q40 26 54 34'
                stroke='#a855f7'
                strokeWidth='1.1'
              />
            </svg>
            <svg
              width='18'
              height='28'
              viewBox='0 0 18 28'
              fill='none'
              className='absolute top-9 right-5 opacity-60 festival-bob'
            >
              <line
                x1='9'
                y1='0'
                x2='9'
                y2='18'
                stroke='#c084fc'
                strokeWidth='0.8'
              />
              <circle cx='9' cy='21' r='3' fill='#f97316' />
            </svg>
          </div>
        </div>
        <div
          aria-hidden='true'
          className='hidden md:block pointer-events-none select-none fixed bottom-0 left-0 right-0 h-10 z-10'
          style={{
            background:
              'linear-gradient(to top, rgba(124,58,237,0.16), rgba(88,28,135,0.04) 55%, transparent)',
          }}
        />
      </>
    );
  }

  if (id === 'valentines') {
    return (
      <>
        <div
          aria-hidden='true'
          className={`pointer-events-none select-none absolute ${topPositionClass} left-0 right-0 z-20 overflow-hidden`}
        >
          <TopHairline gradient='linear-gradient(90deg, rgba(225,29,72,0.22), rgba(251,113,133,0.9) 50%, rgba(244,114,182,0.22))' />
          <svg
            viewBox='0 0 900 22'
            width='100%'
            height='22'
            preserveAspectRatio='none'
            fill='none'
          >
            <path
              d='M0 6 C140 18 280 2 450 11 C620 20 760 2 900 8'
              stroke='#fb7185'
              strokeOpacity='0.42'
              strokeWidth='1.2'
            />
            {[170, 450, 725].map((cx, i) => (
              <path
                key={cx}
                d={`M${cx} 9 C${cx - 3.5} 5 ${cx - 6} 10 ${cx} 14 C${cx + 6} 10 ${cx + 3.5} 5 ${cx} 9 Z`}
                fill={i === 1 ? '#f43f5e' : '#fda4af'}
                fillOpacity='0.78'
                className={
                  i % 2 === 0 ? 'festival-twinkle-a' : 'festival-twinkle-b'
                }
              />
            ))}
          </svg>
        </div>
        <div
          aria-hidden='true'
          className='hidden lg:block pointer-events-none select-none fixed bottom-4 right-4 z-20 h-20 w-20 rounded-full blur-xl opacity-45 festival-breathe'
          style={{
            background:
              'radial-gradient(circle, rgba(244,63,94,0.45), rgba(244,114,182,0) 70%)',
          }}
        />
      </>
    );
  }

  if (id === 'new-year') {
    return (
      <>
        <div
          aria-hidden='true'
          className={`pointer-events-none select-none absolute ${topPositionClass} left-0 right-0 z-20 overflow-hidden`}
        >
          <TopHairline
            heightClass='h-[2.5px]'
            gradient='linear-gradient(90deg, rgba(245,158,11,0.3), rgba(253,224,71,0.92) 50%, rgba(56,189,248,0.45))'
          />
          <svg
            viewBox='0 0 900 22'
            width='100%'
            height='22'
            preserveAspectRatio='none'
            fill='none'
          >
            <path
              d='M450 2 L416 14 M450 2 L434 17 M450 2 V19 M450 2 L466 17 M450 2 L484 14'
              stroke='#fde047'
              strokeOpacity='0.65'
              strokeWidth='1.1'
            />
            <circle
              cx='210'
              cy='9'
              r='1.7'
              fill='#7dd3fc'
              className='festival-twinkle-b'
            />
            <circle
              cx='450'
              cy='5'
              r='2.3'
              fill='#fef08a'
              className='festival-twinkle-a'
            />
            <circle
              cx='690'
              cy='9'
              r='1.7'
              fill='#38bdf8'
              className='festival-twinkle-b'
            />
          </svg>
        </div>
        <div
          aria-hidden='true'
          className={`hidden md:block pointer-events-none select-none fixed bottom-0 left-4 z-10 w-44 h-44 ${isFestive ? 'festival-beam-sway opacity-75' : 'opacity-45'}`}
          style={{
            background:
              'conic-gradient(from 195deg at 10% 100%, rgba(245,158,11,0.22) 0deg, transparent 36deg)',
          }}
        />
        <div
          aria-hidden='true'
          className={`hidden md:block pointer-events-none select-none fixed bottom-0 right-4 z-10 w-44 h-44 ${isFestive ? 'festival-beam-sway opacity-75' : 'opacity-45'}`}
          style={{
            background:
              'conic-gradient(from 125deg at 90% 100%, rgba(56,189,248,0.22) 0deg, transparent 36deg)',
          }}
        />
      </>
    );
  }

  return null;
};
