'use client';

import Image from 'next/image';
import React from 'react';

import { useOptionalSeasonalEffects } from '@/components/SeasonalEffectsProvider';

export const FestivalViewportChrome: React.FC = () => {
  const seasonal = useOptionalSeasonalEffects();
  if (
    !seasonal?.mounted ||
    !seasonal.activeFestival ||
    seasonal.isPlayerRoute ||
    seasonal.decorationLevel === 'subtle'
  ) {
    return null;
  }

  const id = seasonal.activeFestival.id;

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
        <div className='hidden lg:block absolute top-0 left-5 w-12 festival-sway-l'>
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
        className='hidden xl:block pointer-events-none select-none absolute top-4 left-12 z-20 w-20 opacity-90 festival-float'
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
    );
  }

  return null;
};
