'use client';

import Image from 'next/image';
import React from 'react';

import { useOptionalSeasonalEffects } from '@/components/SeasonalEffectsProvider';

const TopHairline: React.FC<{ gradient: string }> = ({ gradient }) => (
  <div className='h-[2px] w-full' style={{ background: gradient }} />
);

const StarlightChrome: React.FC<{
  gradient: string;
  dots: Array<{ cx: number; cy: number; r: number; fill: string; cls: string }>;
}> = ({ gradient, dots }) => (
  <div
    aria-hidden='true'
    className='pointer-events-none select-none absolute top-0 left-0 right-0 z-20 overflow-hidden'
  >
    <TopHairline gradient={gradient} />
    <svg
      viewBox='0 0 900 20'
      width='100%'
      height='20'
      preserveAspectRatio='none'
      fill='none'
    >
      {dots.map((dot, idx) => (
        <circle
          key={idx}
          cx={dot.cx}
          cy={dot.cy}
          r={dot.r}
          fill={dot.fill}
          className={dot.cls}
        />
      ))}
    </svg>
  </div>
);

export const FestivalViewportChrome: React.FC = () => {
  const seasonal = useOptionalSeasonalEffects();
  if (
    !seasonal?.mounted ||
    !seasonal.activeFestival ||
    seasonal.decorationLevel === 'subtle'
  ) {
    return null;
  }

  const id = seasonal.activeFestival.id;
  const leftOffset = seasonal.isPlayerRoute ? 'left-16' : 'left-5';
  const lanternLeftOffset = seasonal.isPlayerRoute ? 'left-20' : 'left-12';

  if (id === 'christmas') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute top-0 left-0 right-0 z-20 h-6 overflow-hidden'
      >
        <svg
          viewBox='0 0 900 24'
          width='100%'
          height='24'
          preserveAspectRatio='none'
          fill='none'
        >
          <path
            d='M0 2 Q112 13 225 3 Q338 13 450 3 Q562 13 675 3 Q788 13 900 2'
            stroke='#f59e0b'
            strokeOpacity='0.38'
            strokeWidth='1'
          />
          <circle
            cx='72'
            cy='7'
            r='2.3'
            fill='#fde047'
            className='festival-twinkle-a'
          />
          <circle
            cx='158'
            cy='8.5'
            r='2.3'
            fill='#ef4444'
            className='festival-twinkle-b'
          />
          <circle
            cx='225'
            cy='3.5'
            r='2.1'
            fill='#34d399'
            className='festival-twinkle-a'
          />
          <circle
            cx='308'
            cy='8'
            r='2.3'
            fill='#fde047'
            className='festival-twinkle-b'
          />
          <circle
            cx='388'
            cy='7.5'
            r='2.1'
            fill='#fffbeb'
            className='festival-twinkle-a'
          />
          <circle
            cx='450'
            cy='3.5'
            r='2.2'
            fill='#ef4444'
            className='festival-twinkle-b'
          />
          <circle
            cx='524'
            cy='8'
            r='2.3'
            fill='#34d399'
            className='festival-twinkle-a'
          />
          <circle
            cx='606'
            cy='8.5'
            r='2.3'
            fill='#fde047'
            className='festival-twinkle-b'
          />
          <circle
            cx='675'
            cy='3.5'
            r='2.1'
            fill='#fffbeb'
            className='festival-twinkle-a'
          />
          <circle
            cx='756'
            cy='8'
            r='2.3'
            fill='#ef4444'
            className='festival-twinkle-b'
          />
          <circle
            cx='836'
            cy='7'
            r='2.2'
            fill='#fde047'
            className='festival-twinkle-a'
          />
        </svg>
      </div>
    );
  }

  if (id === 'spring-festival') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute top-0 left-0 right-0 z-20'
      >
        <div
          className='h-[2.5px] w-full'
          style={{
            background:
              'linear-gradient(90deg, rgba(245,158,11,0.18), rgba(251,191,36,0.85) 50%, rgba(245,158,11,0.18))',
          }}
        />
        <div
          className={`hidden lg:block absolute top-0 ${leftOffset} w-12 festival-sway-l`}
        >
          <Image
            src='/festivals/cny-lantern-left.webp'
            alt=''
            width={180}
            height={390}
            unoptimized
            priority
            className='w-full h-auto drop-shadow-[0_6px_14px_rgba(245,158,11,0.35)]'
          />
        </div>
      </div>
    );
  }

  if (id === 'dragon-boat') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute top-0 left-0 right-0 z-20 h-[2.5px] opacity-75'
        style={{
          background:
            'linear-gradient(90deg, #10b981 0%, #ef4444 25%, #eab308 50%, #f8fafc 75%, #14b8a6 100%)',
        }}
      />
    );
  }

  if (id === 'lantern-festival') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute top-0 left-0 right-0 z-20'
      >
        <TopHairline gradient='linear-gradient(90deg, rgba(234,88,12,0.18), rgba(251,191,36,0.85) 50%, rgba(234,88,12,0.18))' />
        <div
          className={`hidden xl:block absolute top-4 ${lanternLeftOffset} w-20 opacity-90 festival-float`}
        >
          <Image
            src='/festivals/lantern-sky-pair.webp'
            alt=''
            width={160}
            height={119}
            unoptimized
            className='w-full h-auto drop-shadow-[0_4px_12px_rgba(249,115,22,0.35)]'
          />
        </div>
      </div>
    );
  }

  if (id === 'mid-autumn') {
    return (
      <StarlightChrome
        gradient='linear-gradient(90deg, rgba(79,70,229,0.2), rgba(251,191,36,0.82) 50%, rgba(79,70,229,0.2))'
        dots={[
          {
            cx: 110,
            cy: 10,
            r: 1.8,
            fill: '#fde047',
            cls: 'festival-twinkle-a',
          },
          {
            cx: 290,
            cy: 13,
            r: 1.4,
            fill: '#a5b4fc',
            cls: 'festival-twinkle-b',
          },
          {
            cx: 450,
            cy: 8,
            r: 2.1,
            fill: '#fbbf24',
            cls: 'festival-twinkle-a',
          },
          {
            cx: 615,
            cy: 14,
            r: 1.5,
            fill: '#fde047',
            cls: 'festival-twinkle-b',
          },
          {
            cx: 790,
            cy: 9,
            r: 1.8,
            fill: '#818cf8',
            cls: 'festival-twinkle-a',
          },
        ]}
      />
    );
  }

  if (id === 'qixi') {
    return (
      <StarlightChrome
        gradient='linear-gradient(90deg, rgba(99,102,241,0.22), rgba(244,114,182,0.82) 50%, rgba(168,85,247,0.22))'
        dots={[
          {
            cx: 95,
            cy: 12,
            r: 1.8,
            fill: '#f9a8d4',
            cls: 'festival-twinkle-a',
          },
          {
            cx: 230,
            cy: 8,
            r: 1.5,
            fill: '#a5b4fc',
            cls: 'festival-twinkle-b',
          },
          {
            cx: 410,
            cy: 13,
            r: 2.0,
            fill: '#f472b6',
            cls: 'festival-twinkle-a',
          },
          {
            cx: 560,
            cy: 7,
            r: 1.6,
            fill: '#c4b5fd',
            cls: 'festival-twinkle-b',
          },
          {
            cx: 740,
            cy: 11,
            r: 1.9,
            fill: '#f9a8d4',
            cls: 'festival-twinkle-a',
          },
        ]}
      />
    );
  }

  if (id === 'halloween') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute top-0 left-0 right-0 z-20 overflow-hidden'
      >
        <TopHairline gradient='linear-gradient(90deg, rgba(234,88,12,0.75), rgba(124,58,237,0.75), rgba(234,88,12,0.75))' />
        {!seasonal.isPlayerRoute && (
          <svg
            viewBox='0 0 64 48'
            width='64'
            height='48'
            fill='none'
            className='hidden md:block absolute top-0 left-0 opacity-35'
          >
            <path
              d='M0 0 L52 16 M0 0 L34 36 M0 0 L14 44 M18 6 Q16 14 8 18 M34 11 Q28 24 14 31'
              stroke='#fb923c'
              strokeWidth='1'
            />
          </svg>
        )}
        <svg
          viewBox='0 0 64 48'
          width='64'
          height='48'
          fill='none'
          className='hidden md:block absolute top-0 right-0 opacity-35'
        >
          <path
            d='M64 0 L12 16 M64 0 L30 36 M64 0 L50 44 M46 6 Q48 14 56 18 M30 11 Q36 24 50 31'
            stroke='#a855f7'
            strokeWidth='1'
          />
        </svg>
      </div>
    );
  }

  if (id === 'valentines') {
    return (
      <StarlightChrome
        gradient='linear-gradient(90deg, rgba(225,29,72,0.2), rgba(251,113,133,0.85) 50%, rgba(244,114,182,0.2))'
        dots={[
          {
            cx: 120,
            cy: 11,
            r: 1.7,
            fill: '#fda4af',
            cls: 'festival-twinkle-a',
          },
          {
            cx: 280,
            cy: 9,
            r: 1.5,
            fill: '#f472b6',
            cls: 'festival-twinkle-b',
          },
          {
            cx: 450,
            cy: 12,
            r: 2.0,
            fill: '#fb7185',
            cls: 'festival-twinkle-a',
          },
          {
            cx: 630,
            cy: 8,
            r: 1.6,
            fill: '#f9a8d4',
            cls: 'festival-twinkle-b',
          },
          {
            cx: 780,
            cy: 11,
            r: 1.7,
            fill: '#fda4af',
            cls: 'festival-twinkle-a',
          },
        ]}
      />
    );
  }

  if (id === 'new-year') {
    return (
      <StarlightChrome
        gradient='linear-gradient(90deg, rgba(245,158,11,0.25), rgba(253,224,71,0.88) 50%, rgba(56,189,248,0.35))'
        dots={[
          {
            cx: 90,
            cy: 10,
            r: 1.8,
            fill: '#fde047',
            cls: 'festival-twinkle-a',
          },
          {
            cx: 250,
            cy: 12,
            r: 1.6,
            fill: '#7dd3fc',
            cls: 'festival-twinkle-b',
          },
          {
            cx: 440,
            cy: 8,
            r: 2.1,
            fill: '#fbbf24',
            cls: 'festival-twinkle-a',
          },
          {
            cx: 610,
            cy: 13,
            r: 1.7,
            fill: '#fde047',
            cls: 'festival-twinkle-b',
          },
          {
            cx: 790,
            cy: 9,
            r: 1.8,
            fill: '#38bdf8',
            cls: 'festival-twinkle-a',
          },
        ]}
      />
    );
  }

  return null;
};
