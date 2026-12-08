'use client';

import Image from 'next/image';
import React from 'react';

import { useOptionalSeasonalEffects } from '@/components/SeasonalEffectsProvider';

export const FestivalHeroRim: React.FC = () => {
  const seasonal = useOptionalSeasonalEffects();
  if (
    !seasonal?.mounted ||
    !seasonal.activeFestival ||
    seasonal.decorationLevel === 'subtle'
  ) {
    return null;
  }

  const { id } = seasonal.activeFestival;
  const isFestive = seasonal.decorationLevel === 'festive';

  if (id === 'christmas') {
    return (
      <>
        <div
          aria-hidden='true'
          className='pointer-events-none select-none absolute -top-3.5 sm:-top-4 left-1/2 -translate-x-1/2 z-30 w-40 sm:w-52'
        >
          <Image
            src='/festivals/christmas-snow-ledge.webp'
            alt=''
            width={518}
            height={96}
            unoptimized
            priority
            className='w-full h-auto opacity-85 brightness-110 dark:brightness-100 dark:opacity-95 drop-shadow-[0_2px_6px_rgba(148,163,184,0.45)] dark:drop-shadow-[0_3px_8px_rgba(186,230,253,0.4)]'
          />
        </div>
        <div
          aria-hidden='true'
          className='pointer-events-none select-none absolute inset-0 z-30'
        >
          <svg
            width='20'
            height='20'
            viewBox='0 0 20 20'
            fill='none'
            className='absolute top-2 left-2 opacity-70'
          >
            <path
              d='M10 2 V18 M2 10 H18 M5 5 L15 15 M15 5 L5 15'
              stroke='#bae6fd'
              strokeWidth='1.1'
              strokeLinecap='round'
            />
          </svg>
          <svg
            width='20'
            height='20'
            viewBox='0 0 20 20'
            fill='none'
            className='absolute top-2 right-2 opacity-70'
          >
            <path
              d='M10 2 V18 M2 10 H18 M5 5 L15 15 M15 5 L5 15'
              stroke='#fde047'
              strokeWidth='1.1'
              strokeLinecap='round'
            />
          </svg>
        </div>
      </>
    );
  }

  if (id === 'spring-festival') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute inset-0 z-30'
      >
        <svg
          viewBox='0 0 600 200'
          width='100%'
          height='100%'
          preserveAspectRatio='none'
          fill='none'
        >
          <path
            d='M14 26 V10 H36 M22 10 V18 H30'
            stroke='#f59e0b'
            strokeOpacity='0.6'
            strokeWidth='1.6'
          />
          <path
            d='M564 10 H586 V26 M570 10 V18 H578'
            stroke='#f59e0b'
            strokeOpacity='0.6'
            strokeWidth='1.6'
          />
          <path
            d='M14 174 V190 H36 M22 190 V182 H30'
            stroke='#f59e0b'
            strokeOpacity='0.5'
            strokeWidth='1.6'
          />
          <path
            d='M564 190 H586 V174 M570 190 V182 H578'
            stroke='#f59e0b'
            strokeOpacity='0.5'
            strokeWidth='1.6'
          />
          <path
            d='M294 6 L300 2 L306 6 L300 10 Z'
            fill='#fbbf24'
            fillOpacity='0.8'
          />
        </svg>
      </div>
    );
  }

  if (id === 'lantern-festival') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute inset-0 z-30'
      >
        <div
          className='absolute top-0 left-8 right-8 h-[2px] rounded-full opacity-75'
          style={{
            background:
              'linear-gradient(90deg, transparent, rgba(251,191,36,0.85), rgba(249,115,22,0.75), transparent)',
          }}
        />
        <svg
          width='22'
          height='28'
          viewBox='0 0 22 28'
          fill='none'
          className='absolute -top-1 left-2 opacity-85 festival-sway-l'
        >
          <rect
            x='6'
            y='5'
            width='10'
            height='11'
            rx='4.5'
            fill='#ea580c'
            stroke='#fde047'
            strokeWidth='1'
          />
          <line
            x1='11'
            y1='16'
            x2='11'
            y2='24'
            stroke='#fbbf24'
            strokeWidth='1'
          />
        </svg>
        <svg
          width='22'
          height='28'
          viewBox='0 0 22 28'
          fill='none'
          className='absolute -top-1 right-2 opacity-85 festival-sway-r'
        >
          <rect
            x='6'
            y='5'
            width='10'
            height='11'
            rx='4.5'
            fill='#ea580c'
            stroke='#fde047'
            strokeWidth='1'
          />
          <line
            x1='11'
            y1='16'
            x2='11'
            y2='24'
            stroke='#fbbf24'
            strokeWidth='1'
          />
        </svg>
      </div>
    );
  }

  if (id === 'mid-autumn') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute inset-0 z-30'
      >
        <svg
          width='60'
          height='32'
          viewBox='0 0 60 32'
          fill='none'
          className='absolute top-2 right-2 opacity-75'
        >
          <path
            d='M40 4 C33 6 30 14 35 20 C39 24 46 24 49 20 C42 21 38 16 39 10 C39.5 7 40 5 40 4 Z'
            fill='#fbbf24'
          />
          <path
            d='M10 24 C17 24 20 18 27 18 C32 18 35 21 40 20'
            stroke='#fde047'
            strokeOpacity='0.75'
            strokeWidth='1.2'
            strokeLinecap='round'
          />
        </svg>
        <svg
          width='52'
          height='26'
          viewBox='0 0 52 26'
          fill='none'
          className='absolute bottom-2 left-2 opacity-65'
        >
          <path
            d='M4 18 C12 18 14 11 22 11 C28 11 31 15 38 14 C44 13 46 9 50 9'
            stroke='#fbbf24'
            strokeOpacity='0.72'
            strokeWidth='1.2'
            strokeLinecap='round'
          />
        </svg>
      </div>
    );
  }

  if (id === 'dragon-boat') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute inset-0 z-30'
      >
        <svg
          width='34'
          height='34'
          viewBox='0 0 34 34'
          fill='none'
          className='absolute top-1.5 left-1.5 opacity-80'
        >
          <path
            d='M5 24 Q10 10 26 6 Q18 18 5 24 Z'
            fill='#10b981'
            fillOpacity='0.72'
          />
          <path
            d='M8 27 Q16 18 28 17 Q18 25 8 27 Z'
            fill='#14b8a6'
            fillOpacity='0.62'
          />
        </svg>
        <div
          className='absolute bottom-0 left-1/2 -translate-x-1/2 w-28 h-[2px] rounded-full opacity-80'
          style={{
            background:
              'linear-gradient(90deg, #10b981, #ef4444, #eab308, #f8fafc, #14b8a6)',
          }}
        />
      </div>
    );
  }

  if (id === 'qixi') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute inset-0 z-30'
      >
        <svg
          width='48'
          height='36'
          viewBox='0 0 48 36'
          fill='none'
          className='absolute top-2 left-2 opacity-75'
        >
          <path
            d='M6 26 Q14 12 36 8'
            stroke='#a5b4fc'
            strokeOpacity='0.55'
            strokeDasharray='2 3'
            strokeWidth='1'
          />
          <path
            d='M16 4 L17.3 7.7 L21 9 L17.3 10.3 L16 14 L14.7 10.3 L11 9 L14.7 7.7 Z'
            fill='#f9a8d4'
          />
        </svg>
        <svg
          width='48'
          height='36'
          viewBox='0 0 48 36'
          fill='none'
          className='absolute bottom-2 right-2 opacity-75'
        >
          <path
            d='M42 10 Q34 24 12 28'
            stroke='#f472b6'
            strokeOpacity='0.55'
            strokeDasharray='2 3'
            strokeWidth='1'
          />
          <path
            d='M32 20 L33.2 23.8 L37 25 L33.2 26.2 L32 30 L30.8 26.2 L27 25 L30.8 23.8 Z'
            fill='#c7d2fe'
          />
        </svg>
      </div>
    );
  }

  if (id === 'halloween') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute inset-0 z-30'
      >
        <svg
          width='42'
          height='42'
          viewBox='0 0 42 42'
          fill='none'
          className='absolute top-0 left-0 opacity-55'
        >
          <path
            d='M0 0 L34 12 M0 0 L24 26 M0 0 L10 34 M12 4 Q10 11 4 14 M24 8 Q19 18 10 24'
            stroke='#fb923c'
            strokeWidth='1.1'
          />
        </svg>
        <svg
          width='42'
          height='42'
          viewBox='0 0 42 42'
          fill='none'
          className='absolute bottom-0 right-0 opacity-55'
        >
          <path
            d='M42 42 L8 30 M42 42 L18 16 M42 42 L32 8 M30 38 Q32 31 38 28 M18 34 Q23 24 32 18'
            stroke='#a855f7'
            strokeWidth='1.1'
          />
        </svg>
        <svg
          width='28'
          height='14'
          viewBox='0 0 28 14'
          fill='none'
          className='absolute top-1.5 right-6 opacity-70'
        >
          <path
            d='M4 8 Q9 2 14 7 Q19 2 24 8 Q19 6 14 11 Q9 6 4 8 Z'
            fill='#c084fc'
          />
        </svg>
      </div>
    );
  }

  if (id === 'valentines') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute inset-0 z-30'
      >
        <svg
          viewBox='0 0 600 200'
          width='100%'
          height='100%'
          preserveAspectRatio='none'
          fill='none'
        >
          <path
            d='M10 26 V10 H30 M14 30 V14 H34'
            stroke='#fb7185'
            strokeOpacity='0.55'
            strokeWidth='1.2'
          />
          <path
            d='M590 174 V190 H570 M586 170 V186 H566'
            stroke='#f472b6'
            strokeOpacity='0.55'
            strokeWidth='1.2'
          />
        </svg>
        <svg
          width='24'
          height='22'
          viewBox='0 0 24 22'
          fill='none'
          className='absolute top-2 left-2 opacity-75'
        >
          <path
            d='M12 6 C8 1 2 4 4 10 C6 15 12 19 12 19 C12 19 18 15 20 10 C22 4 16 1 12 6 Z'
            fill='#fb7185'
            fillOpacity='0.65'
          />
        </svg>
      </div>
    );
  }

  if (id === 'new-year') {
    return (
      <div
        aria-hidden='true'
        className='pointer-events-none select-none absolute inset-0 z-30 overflow-hidden'
      >
        {isFestive && (
          <div
            className='absolute top-0 left-0 right-0 h-[2px] festival-shimmer-sweep'
            style={{
              background:
                'linear-gradient(90deg, transparent 0%, #fde047 50%, #38bdf8 75%, transparent 100%)',
            }}
          />
        )}
        <svg
          viewBox='0 0 600 200'
          width='100%'
          height='100%'
          preserveAspectRatio='none'
          fill='none'
        >
          <path
            d='M10 24 L24 10 H36 M590 24 L576 10 H564 M10 176 L24 190 H36 M590 176 L576 190 H564'
            stroke='#fbbf24'
            strokeOpacity='0.65'
            strokeWidth='1.4'
          />
        </svg>
      </div>
    );
  }

  return null;
};
