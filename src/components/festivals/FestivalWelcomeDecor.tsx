'use client';

import Image from 'next/image';
import React from 'react';

import { getEffectiveNewYearYear } from '@/lib/festivals';

import { useLanguage } from '@/components/LanguageProvider';
import { useOptionalSeasonalEffects } from '@/components/SeasonalEffectsProvider';

const buildLeftFadeMask = (opaqueAt: string): React.CSSProperties => {
  const mask = `linear-gradient(to right, transparent 0%, black ${opaqueAt}, black 100%)`;
  return { maskImage: mask, WebkitMaskImage: mask };
};

const TwilightBackdrop: React.FC<{
  gradient: string;
  desktopOnly?: boolean;
}> = ({ gradient, desktopOnly = false }) => (
  <div
    aria-hidden='true'
    className={`${
      desktopOnly ? 'hidden sm:block ' : ''
    }pointer-events-none select-none absolute inset-0 z-0 dark:hidden`}
    style={{ background: gradient }}
  />
);

export const FestivalWelcomeBadge: React.FC = () => {
  const seasonal = useOptionalSeasonalEffects();
  const { convert } = useLanguage();

  if (!seasonal?.mounted || !seasonal.activeFestival) {
    return null;
  }

  return (
    <span
      className='festival-badge-pill inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-slate-800 dark:text-slate-100'
      data-festival-badge={seasonal.activeFestival.id}
    >
      <span aria-hidden='true'>{seasonal.activeFestival.emoji}</span>
      <span>{convert(seasonal.activeFestival.shortLabel)}</span>
    </span>
  );
};

export const FestivalWelcomeDecor: React.FC = () => {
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
  const boostClass = isFestive ? 'brightness-105 saturate-110' : '';

  if (id === 'christmas') {
    return (
      <div
        aria-hidden='true'
        className={`pointer-events-none select-none absolute -top-1 -right-1 z-0 w-24 sm:w-44 md:w-48 opacity-95 ${boostClass}`}
      >
        <Image
          src='/festivals/christmas-corner-sprig.webp'
          alt=''
          width={282}
          height={282}
          unoptimized
          priority
          className='w-full h-auto drop-shadow-[0_6px_14px_rgba(0,0,0,0.3)]'
        />
      </div>
    );
  }

  if (id === 'spring-festival') {
    return (
      <>
        <div
          aria-hidden='true'
          className={`hidden sm:block pointer-events-none select-none absolute top-0 right-24 md:right-32 z-0 w-20 md:w-24 festival-sway-l ${boostClass}`}
        >
          <Image
            src='/festivals/cny-fu-charm.webp'
            alt=''
            width={192}
            height={306}
            unoptimized
            priority
            className='w-full h-auto drop-shadow-[0_8px_16px_rgba(220,38,38,0.35)]'
          />
        </div>
        <div
          aria-hidden='true'
          className={`pointer-events-none select-none absolute -top-1 right-2 sm:right-6 z-0 w-11 sm:w-16 festival-sway-r ${boostClass}`}
        >
          <Image
            src='/festivals/cny-lantern-right.webp'
            alt=''
            width={180}
            height={390}
            unoptimized
            priority
            className='w-full h-auto drop-shadow-[0_8px_16px_rgba(245,158,11,0.35)]'
          />
        </div>
      </>
    );
  }

  if (id === 'lantern-festival') {
    return (
      <>
        <TwilightBackdrop
          desktopOnly
          gradient='linear-gradient(96deg, transparent 36%, rgba(30,27,75,0.18) 56%, rgba(30,27,75,0.54) 80%, rgba(15,23,42,0.72) 100%)'
        />
        <div
          aria-hidden='true'
          className={`hidden sm:block pointer-events-none select-none absolute -top-1 right-0 z-0 w-72 md:w-96 lg:w-[440px] ${boostClass}`}
        >
          <Image
            src='/festivals/lantern-canopy.webp'
            alt=''
            width={760}
            height={288}
            unoptimized
            priority
            style={buildLeftFadeMask('18%')}
            className='relative w-full h-auto drop-shadow-[0_6px_16px_rgba(249,115,22,0.35)]'
          />
        </div>
      </>
    );
  }

  if (id === 'mid-autumn') {
    return (
      <>
        <TwilightBackdrop gradient='linear-gradient(96deg, transparent 38%, rgba(15,23,42,0.2) 58%, rgba(30,27,75,0.6) 82%, rgba(15,23,42,0.8) 100%)' />
        <div
          aria-hidden='true'
          className={`pointer-events-none select-none absolute -top-2 right-0 z-0 w-52 sm:w-72 md:w-80 lg:w-96 ${boostClass}`}
        >
          <Image
            src='/festivals/mid-autumn-moon.webp'
            alt=''
            width={620}
            height={322}
            unoptimized
            priority
            style={buildLeftFadeMask('14%')}
            className='relative w-full h-auto drop-shadow-[0_6px_22px_rgba(250,204,21,0.25)]'
          />
        </div>
      </>
    );
  }

  if (id === 'dragon-boat') {
    return (
      <div
        aria-hidden='true'
        className={`pointer-events-none select-none absolute -top-1 -right-1 z-0 w-24 sm:w-32 md:w-36 festival-sway-r ${boostClass}`}
      >
        <Image
          src='/festivals/dragon-boat-sachet.webp'
          alt=''
          width={280}
          height={394}
          unoptimized
          priority
          className='w-full h-auto drop-shadow-[0_6px_14px_rgba(0,0,0,0.28)]'
        />
      </div>
    );
  }

  if (id === 'qixi') {
    return (
      <>
        <TwilightBackdrop
          desktopOnly
          gradient='linear-gradient(96deg, transparent 36%, rgba(49,46,129,0.2) 56%, rgba(30,27,75,0.6) 80%, rgba(15,23,42,0.78) 100%)'
        />
        <div
          aria-hidden='true'
          className={`hidden sm:block pointer-events-none select-none absolute top-0 right-0 z-0 w-72 md:w-[420px] lg:w-[500px] ${boostClass}`}
        >
          <Image
            src='/festivals/qixi-nebula.webp'
            alt=''
            width={760}
            height={195}
            unoptimized
            priority
            style={buildLeftFadeMask('20%')}
            className='relative w-full h-auto opacity-95'
          />
        </div>
      </>
    );
  }

  if (id === 'halloween') {
    return (
      <>
        <TwilightBackdrop gradient='linear-gradient(96deg, transparent 42%, rgba(15,23,42,0.2) 62%, rgba(15,23,42,0.58) 84%, rgba(15,23,42,0.78) 100%)' />
        <div
          aria-hidden='true'
          className={`pointer-events-none select-none absolute top-0 right-0 z-0 w-48 sm:w-64 md:w-72 ${boostClass}`}
        >
          <Image
            src='/festivals/halloween-corner.webp'
            alt=''
            width={560}
            height={297}
            unoptimized
            priority
            style={buildLeftFadeMask('12%')}
            className='relative w-full h-auto drop-shadow-[0_4px_14px_rgba(249,115,22,0.28)]'
          />
        </div>
      </>
    );
  }

  if (id === 'valentines') {
    return (
      <div
        aria-hidden='true'
        className={`hidden sm:block pointer-events-none select-none absolute -top-1 right-0 z-0 w-64 md:w-88 lg:w-[420px] ${boostClass}`}
      >
        <Image
          src='/festivals/valentines-ribbon.webp'
          alt=''
          width={720}
          height={177}
          unoptimized
          priority
          style={buildLeftFadeMask('18%')}
          className='w-full h-auto drop-shadow-[0_6px_14px_rgba(244,63,94,0.3)]'
        />
      </div>
    );
  }

  if (id === 'new-year') {
    const incomingYear = getEffectiveNewYearYear();
    return (
      <>
        <TwilightBackdrop gradient='linear-gradient(96deg, transparent 36%, rgba(15,23,42,0.22) 56%, rgba(15,23,42,0.58) 80%, rgba(15,23,42,0.78) 100%)' />
        <div
          aria-hidden='true'
          className={`pointer-events-none select-none absolute top-0 right-0 z-0 w-56 sm:w-80 md:w-[440px] ${boostClass}`}
        >
          <Image
            src='/festivals/new-year-fireworks.webp'
            alt=''
            width={760}
            height={220}
            unoptimized
            priority
            style={buildLeftFadeMask('18%')}
            className='relative w-full h-auto'
          />
          <span className='hidden sm:block absolute bottom-2 right-6 text-xl md:text-2xl font-black tracking-[0.2em] text-amber-300/45 dark:text-amber-300/35'>
            {incomingYear}
          </span>
        </div>
      </>
    );
  }

  return null;
};
