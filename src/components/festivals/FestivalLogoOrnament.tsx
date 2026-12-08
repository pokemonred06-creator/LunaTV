'use client';

import Image from 'next/image';
import React from 'react';

import { useOptionalSeasonalEffects } from '@/components/SeasonalEffectsProvider';

interface FestivalLogoOrnamentProps {
  size?: 'sm' | 'md';
}

export const FestivalLogoOrnament: React.FC<FestivalLogoOrnamentProps> = ({
  size = 'md',
}) => {
  const seasonal = useOptionalSeasonalEffects();
  if (!seasonal?.mounted || !seasonal.activeFestival) {
    return null;
  }

  const festivalId = seasonal.activeFestival.id;
  const isSm = size === 'sm';

  if (festivalId === 'christmas') {
    return (
      <span
        aria-hidden='true'
        className={`pointer-events-none select-none absolute z-20 ${
          isSm
            ? '-top-2.5 -left-1 w-7 -rotate-6'
            : '-top-3.5 -left-1.5 w-9 -rotate-6'
        }`}
      >
        <Image
          src='/festivals/christmas-santa-hat.webp'
          alt=''
          width={136}
          height={103}
          unoptimized
          priority
          className='w-full h-auto drop-shadow-[0_2px_4px_rgba(0,0,0,0.45)]'
        />
      </span>
    );
  }

  if (festivalId === 'halloween') {
    return (
      <span
        aria-hidden='true'
        className={`pointer-events-none select-none absolute z-20 ${
          isSm
            ? '-top-3 -left-1.5 w-8 -rotate-3'
            : '-top-4 -left-1.5 w-10 -rotate-3'
        }`}
      >
        <Image
          src='/festivals/halloween-witch-hat.webp'
          alt=''
          width={142}
          height={119}
          unoptimized
          priority
          className='w-full h-auto drop-shadow-[0_3px_5px_rgba(0,0,0,0.5)]'
        />
      </span>
    );
  }

  if (festivalId === 'spring-festival') {
    return (
      <span
        aria-hidden='true'
        className={`pointer-events-none select-none absolute z-20 festival-sway-r ${
          isSm ? '-bottom-1.5 -right-1 w-3.5' : '-bottom-2 -right-1.5 w-4'
        }`}
      >
        <svg viewBox='0 0 18 22' width='100%' height='100%' fill='none'>
          <rect
            x='5'
            y='3'
            width='8'
            height='8'
            rx='1.5'
            transform='rotate(45 9 7)'
            fill='#dc2626'
            stroke='#fbbf24'
            strokeWidth='1.3'
          />
          <path
            d='M9 12.5 V20 M7 13 V19 M11 13 V19'
            stroke='#fbbf24'
            strokeWidth='1.1'
          />
        </svg>
      </span>
    );
  }

  if (festivalId === 'lantern-festival') {
    return (
      <span
        aria-hidden='true'
        className={`pointer-events-none select-none absolute z-20 festival-sway-l ${
          isSm ? '-top-1.5 -right-1.5 w-3.5' : '-top-2 -right-1.5 w-4'
        }`}
      >
        <svg viewBox='0 0 18 22' width='100%' height='100%' fill='none'>
          <rect
            x='4'
            y='4'
            width='10'
            height='11'
            rx='4.5'
            fill='#ea580c'
            stroke='#fde047'
            strokeWidth='1.2'
          />
          <line
            x1='9'
            y1='15'
            x2='9'
            y2='20'
            stroke='#fbbf24'
            strokeWidth='1.1'
          />
        </svg>
      </span>
    );
  }

  if (festivalId === 'mid-autumn') {
    return (
      <span
        aria-hidden='true'
        className={`pointer-events-none select-none absolute z-20 ${
          isSm ? '-top-1.5 -right-1.5 w-3.5' : '-top-2 -right-2 w-4.5'
        }`}
      >
        <svg viewBox='0 0 20 20' width='100%' height='100%' fill='none'>
          <path
            d='M12 2 C7.5 3.5 5 8.5 8.2 13 C10.8 16.5 15.8 16.2 17.6 13.4 C13.2 14.2 10 11 10.6 6.5 C11 4.2 11.6 2.8 12 2 Z'
            fill='#fbbf24'
          />
          <circle cx='16' cy='5' r='1.4' fill='#fef08a' />
        </svg>
      </span>
    );
  }

  if (festivalId === 'dragon-boat') {
    return (
      <span
        aria-hidden='true'
        className={`pointer-events-none select-none absolute z-20 ${
          isSm ? '-top-1.5 -left-1.5 w-4' : '-top-2 -left-2 w-5'
        }`}
      >
        <svg viewBox='0 0 22 22' width='100%' height='100%' fill='none'>
          <path d='M3 16 Q6 6 18 4 Q12 12 3 16 Z' fill='#10b981' />
          <path d='M6 19 Q11 12 20 12 Q14 17 6 19 Z' fill='#14b8a6' />
        </svg>
      </span>
    );
  }

  if (festivalId === 'qixi') {
    return (
      <span
        aria-hidden='true'
        className={`pointer-events-none select-none absolute z-20 festival-twinkle-a ${
          isSm ? '-top-1.5 -right-1.5 w-4' : '-top-2 -right-2 w-5'
        }`}
      >
        <svg viewBox='0 0 22 22' width='100%' height='100%' fill='none'>
          <path
            d='M8 2 L9.5 6.5 L14 8 L9.5 9.5 L8 14 L6.5 9.5 L2 8 L6.5 6.5 Z'
            fill='#f9a8d4'
          />
          <path
            d='M16 11 L17 14 L20 15 L17 16 L16 19 L15 16 L12 15 L15 14 Z'
            fill='#a5b4fc'
          />
        </svg>
      </span>
    );
  }

  if (festivalId === 'valentines') {
    return (
      <span
        aria-hidden='true'
        className={`pointer-events-none select-none absolute z-20 festival-breathe ${
          isSm ? '-top-1.5 -right-1.5 w-3.5' : '-top-2 -right-1.5 w-4.5'
        }`}
      >
        <svg viewBox='0 0 20 18' width='100%' height='100%' fill='none'>
          <path
            d='M10 4.5 C6.5 0.5 1.5 3.2 3 8.2 C4.5 12.5 10 16 10 16 C10 16 15.5 12.5 17 8.2 C18.5 3.2 13.5 0.5 10 4.5 Z'
            fill='#f43f5e'
            stroke='#fecdd3'
            strokeWidth='1'
          />
        </svg>
      </span>
    );
  }

  if (festivalId === 'new-year') {
    return (
      <span
        aria-hidden='true'
        className={`pointer-events-none select-none absolute z-20 festival-twinkle-a ${
          isSm ? '-top-1.5 -right-1.5 w-4' : '-top-2 -right-2 w-4.5'
        }`}
      >
        <svg viewBox='0 0 20 20' width='100%' height='100%' fill='none'>
          <path
            d='M10 1 L12 8 L19 10 L12 12 L10 19 L8 12 L1 10 L8 8 Z'
            fill='#fde047'
          />
          <circle cx='10' cy='10' r='2' fill='#38bdf8' />
        </svg>
      </span>
    );
  }

  return null;
};
