'use client';

import Image from 'next/image';
import React from 'react';

import { useOptionalSeasonalEffects } from '@/components/SeasonalEffectsProvider';

export const FestivalHeroRim: React.FC = () => {
  const seasonal = useOptionalSeasonalEffects();
  if (
    !seasonal?.mounted ||
    !seasonal.activeFestival ||
    seasonal.isPlayerRoute ||
    seasonal.decorationLevel === 'subtle'
  ) {
    return null;
  }

  const { id } = seasonal.activeFestival;

  if (id === 'christmas') {
    return (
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
            strokeOpacity='0.55'
            strokeWidth='1.6'
          />
          <path
            d='M564 10 H586 V26 M570 10 V18 H578'
            stroke='#f59e0b'
            strokeOpacity='0.55'
            strokeWidth='1.6'
          />
          <path
            d='M14 174 V190 H36 M22 190 V182 H30'
            stroke='#f59e0b'
            strokeOpacity='0.45'
            strokeWidth='1.6'
          />
          <path
            d='M564 190 H586 V174 M570 190 V182 H578'
            stroke='#f59e0b'
            strokeOpacity='0.45'
            strokeWidth='1.6'
          />
        </svg>
      </div>
    );
  }

  return null;
};
