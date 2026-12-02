import type { SVGProps } from 'react';

/** Portrait screen and play mark distinguish short dramas from movie clapperboards. */
export default function ShortDramaIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      xmlns='http://www.w3.org/2000/svg'
      width={24}
      height={24}
      viewBox='0 0 24 24'
      fill='none'
      stroke='currentColor'
      strokeWidth={1.8}
      strokeLinecap='round'
      strokeLinejoin='round'
      {...props}
      data-icon='short-drama'
      aria-hidden='true'
      focusable='false'
    >
      <rect x={5} y={2} width={14} height={20} rx={3} />
      <path d='m10 8 5 4-5 4Z' />
      <path d='M10 19h4' />
    </svg>
  );
}
