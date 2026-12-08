'use client';

import Image from 'next/image';
import React from 'react';

import { useOptionalSeasonalEffects } from '@/components/SeasonalEffectsProvider';

const SidebarTwilightFade: React.FC<{ gradient: string }> = ({ gradient }) => (
  <div
    aria-hidden='true'
    className='pointer-events-none select-none absolute inset-0 z-0 dark:hidden'
    style={{ background: gradient }}
  />
);

const buildSidebarMask = (
  edge = 'linear-gradient(to top, black 0%, black 68%, transparent 100%)',
): React.CSSProperties => ({
  maskImage: edge,
  WebkitMaskImage: edge,
});

export const FestivalSidebarDivider: React.FC = () => {
  const seasonal = useOptionalSeasonalEffects();
  const id = seasonal?.mounted ? seasonal.activeFestival?.id : undefined;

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

  if (id) {
    return (
      <div
        className='h-[1.5px] mx-4 my-3 rounded-full opacity-80'
        style={{
          background:
            'linear-gradient(90deg, transparent, var(--festival-border), transparent)',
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

  if (id === 'lantern-festival') {
    return (
      <div
        aria-hidden='true'
        className='hidden [@media(min-height:740px)]:flex justify-center pointer-events-none select-none mt-auto pb-3 pt-2'
      >
        <div className='w-20 festival-float'>
          <Image
            src='/festivals/lantern-sky-pair.webp'
            alt=''
            width={160}
            height={119}
            unoptimized
            className='w-full h-auto drop-shadow-[0_6px_14px_rgba(249,115,22,0.35)]'
          />
        </div>
      </div>
    );
  }

  if (id === 'mid-autumn') {
    return (
      <div
        aria-hidden='true'
        className='hidden [@media(min-height:740px)]:block pointer-events-none select-none relative mt-auto pt-4 overflow-hidden'
      >
        <SidebarTwilightFade gradient='linear-gradient(to top, rgba(15,23,42,0.78) 0%, rgba(30,27,75,0.42) 55%, transparent 100%)' />
        <div className='relative z-10 w-40 mx-auto pb-1'>
          <Image
            src='/festivals/mid-autumn-moon.webp'
            alt=''
            width={620}
            height={322}
            unoptimized
            style={buildSidebarMask(
              'linear-gradient(to right, transparent 0%, black 16%, black 84%, transparent 100%)',
            )}
            className='w-full h-auto drop-shadow-[0_4px_12px_rgba(250,204,21,0.25)]'
          />
        </div>
      </div>
    );
  }

  if (id === 'qixi') {
    return (
      <div
        aria-hidden='true'
        className='hidden [@media(min-height:740px)]:block pointer-events-none select-none relative mt-auto pt-4 overflow-hidden'
      >
        <SidebarTwilightFade gradient='linear-gradient(to top, rgba(30,27,75,0.78) 0%, rgba(49,46,129,0.38) 55%, transparent 100%)' />
        <div className='relative z-10 w-44 mx-auto pb-1'>
          <Image
            src='/festivals/qixi-nebula.webp'
            alt=''
            width={760}
            height={195}
            unoptimized
            style={buildSidebarMask(
              'linear-gradient(to right, transparent 0%, black 18%, black 88%, transparent 100%)',
            )}
            className='w-full h-auto'
          />
        </div>
      </div>
    );
  }

  if (id === 'halloween') {
    return (
      <div
        aria-hidden='true'
        className='hidden [@media(min-height:740px)]:block pointer-events-none select-none relative mt-auto pt-4 overflow-hidden'
      >
        <SidebarTwilightFade gradient='linear-gradient(to top, rgba(15,23,42,0.78) 0%, rgba(15,23,42,0.35) 58%, transparent 100%)' />
        <div className='relative z-10 ml-auto -mr-1 w-36 pb-1'>
          <Image
            src='/festivals/halloween-corner.webp'
            alt=''
            width={560}
            height={297}
            unoptimized
            style={buildSidebarMask(
              'linear-gradient(to right, transparent 0%, black 18%, black 100%)',
            )}
            className='w-full h-auto drop-shadow-[0_4px_12px_rgba(249,115,22,0.28)]'
          />
        </div>
      </div>
    );
  }

  if (id === 'valentines') {
    return (
      <div
        aria-hidden='true'
        className='hidden [@media(min-height:740px)]:block pointer-events-none select-none relative mt-auto pb-2 pt-3 overflow-hidden'
      >
        <div className='w-40 mx-auto'>
          <Image
            src='/festivals/valentines-ribbon.webp'
            alt=''
            width={720}
            height={177}
            unoptimized
            style={buildSidebarMask(
              'linear-gradient(to right, transparent 0%, black 15%, black 85%, transparent 100%)',
            )}
            className='w-full h-auto drop-shadow-[0_4px_10px_rgba(244,63,94,0.28)]'
          />
        </div>
      </div>
    );
  }

  if (id === 'new-year') {
    return (
      <div
        aria-hidden='true'
        className='hidden [@media(min-height:740px)]:block pointer-events-none select-none relative mt-auto pt-4 overflow-hidden'
      >
        <SidebarTwilightFade gradient='linear-gradient(to top, rgba(15,23,42,0.78) 0%, rgba(15,23,42,0.34) 58%, transparent 100%)' />
        <div className='relative z-10 w-44 mx-auto pb-1'>
          <Image
            src='/festivals/new-year-fireworks.webp'
            alt=''
            width={760}
            height={220}
            unoptimized
            style={buildSidebarMask(
              'linear-gradient(to right, transparent 0%, black 18%, black 88%, transparent 100%)',
            )}
            className='w-full h-auto'
          />
        </div>
      </div>
    );
  }

  return null;
};
