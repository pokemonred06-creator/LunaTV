'use client';

import Image from 'next/image';
import React from 'react';

import { useOptionalSeasonalEffects } from '@/components/SeasonalEffectsProvider';

export const FestivalSidebarDivider: React.FC = () => {
  const seasonal = useOptionalSeasonalEffects();
  const id =
    seasonal?.mounted && !seasonal.isPlayerRoute
      ? seasonal.activeFestival?.id
      : undefined;

  if (id === 'dragon-boat') {
    return (
      <div
        className='h-[2px] mx-4 my-3 rounded-full opacity-75'
        style={{
          background:
            'linear-gradient(90deg, #10b981 0%, #ef4444 25%, #eab308 50%, #e2e8f0 75%, #14b8a6 100%)',
        }}
      />
    );
  }

  if (id === 'spring-festival') {
    return (
      <div
        className='h-[1.5px] mx-4 my-3 rounded-full opacity-75'
        style={{
          background:
            'linear-gradient(90deg, transparent, rgba(245,158,11,0.75), transparent)',
        }}
      />
    );
  }

  return (
    <div className='h-[1px] mx-4 my-3 bg-gray-200/50 dark:bg-gray-800/50' />
  );
};

export const FestivalSidebarFooter: React.FC<{ isCollapsed: boolean }> = ({
  isCollapsed,
}) => {
  const seasonal = useOptionalSeasonalEffects();
  if (
    isCollapsed ||
    !seasonal?.mounted ||
    !seasonal.activeFestival ||
    seasonal.isPlayerRoute ||
    seasonal.decorationLevel === 'subtle'
  ) {
    return null;
  }

  const { id } = seasonal.activeFestival;

  if (id === 'dragon-boat') {
    return (
      <div
        aria-hidden='true'
        className='hidden [@media(min-height:740px)]:block pointer-events-none select-none relative mt-auto pt-2 overflow-hidden'
      >
        <div className='-ml-3 -mb-1 w-32 opacity-90'>
          <Image
            src='/festivals/dragon-boat-bamboo.webp'
            alt=''
            width={260}
            height={327}
            unoptimized
            className='w-full h-auto drop-shadow-[0_-4px_10px_rgba(16,185,129,0.2)]'
          />
        </div>
      </div>
    );
  }

  if (id === 'christmas') {
    return (
      <div
        aria-hidden='true'
        className='hidden [@media(min-height:740px)]:block pointer-events-none select-none relative mt-auto pt-2 overflow-hidden'
      >
        <div className='-ml-2 -mb-2 w-28 rotate-180 opacity-85'>
          <Image
            src='/festivals/christmas-corner-sprig.webp'
            alt=''
            width={282}
            height={282}
            unoptimized
            className='w-full h-auto drop-shadow-[0_-4px_10px_rgba(0,0,0,0.25)]'
          />
        </div>
      </div>
    );
  }

  if (id === 'spring-festival') {
    return (
      <div
        aria-hidden='true'
        className='hidden [@media(min-height:740px)]:flex justify-center pointer-events-none select-none mt-auto pb-3 pt-2'
      >
        <div className='w-16 festival-sway-l'>
          <Image
            src='/festivals/cny-fu-charm.webp'
            alt=''
            width={192}
            height={306}
            unoptimized
            className='w-full h-auto drop-shadow-[0_6px_14px_rgba(220,38,38,0.35)]'
          />
        </div>
      </div>
    );
  }

  return null;
};
