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
  if (
    !seasonal?.mounted ||
    !seasonal.activeFestival ||
    seasonal.isPlayerRoute
  ) {
    return null;
  }

  const festivalId = seasonal.activeFestival.id;

  if (festivalId === 'christmas') {
    return (
      <span
        aria-hidden='true'
        className={`pointer-events-none select-none absolute z-20 ${
          size === 'sm'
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
          size === 'sm'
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

  return null;
};
