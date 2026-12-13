import type { Gender } from '@/types/database';

/**
 * Drawn standing child for the Boy / Girl choice (owner 2026-12-12, line style from the owner's sample
 * drawings): a girl with two pigtails, a boy with short spiky hair and a shirt pocket. Our own drawing,
 * outline only (currentColor), so it turns white on the blue "picked" circle.
 */
export function ChildIcon({ gender, className }: { gender: Gender; className?: string }) {
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {/* Head, face, neck */}
      <ellipse cx="32" cy="15.5" rx="8.6" ry="9" />
      <circle cx="28.8" cy="15.6" r=".7" fill="currentColor" />
      <circle cx="35.2" cy="15.6" r=".7" fill="currentColor" />
      <path d="M31 18.4q1 1 2 0" />
      <path d="M28.6 20.6q3.4 2.6 6.8 0" />
      <path d="M30.2 24.4v3M33.8 24.4v3" />

      {gender === 'boy' ? (
        <>
          {/* Short spiky hair and ears */}
          <path d="M23.6 13.2c-1-3 .4-6 2.8-7 .6-1.6 2.4-2.4 4-1.8 1.2-1.4 3.6-1.4 4.8 0 1.8-.2 3.6 1 4 2.8 2 1.2 2.6 3.6 1.8 6" />
          <path d="M23.6 13.2q4.6-.6 7.2-4 2.2 3.4 9.6 4" />
          <path d="M23.4 14.2a2 2 0 0 0 .2 3.8M40.6 14.2a2 2 0 0 1-.2 3.8" />
          {/* Shirt pocket */}
          <rect x="28" y="32" width="8" height="4.2" rx="1" />
        </>
      ) : (
        <>
          {/* Hair with a fringe and two pigtails */}
          <path d="M23.4 15c0-6 3.8-9.6 8.6-9.6s8.6 3.6 8.6 9.6" />
          <path d="M24 12.6q4.6.6 8-4.4 3.4 5 8 4.4" />
          <path d="M23.2 11.6q-5.4 2-6.4 11.4 2.6-2.2 4.4-1.2-.6-4.6 1.6-8" />
          <path d="M40.8 11.6q5.4 2 6.4 11.4-2.6-2.2-4.4-1.2.6-4.6-1.6-8" />
          <circle cx="22.8" cy="12" r="1.3" fill="currentColor" />
          <circle cx="41.2" cy="12" r="1.3" fill="currentColor" />
        </>
      )}

      {/* Shirt with arms, hands */}
      <path d="M30.2 27.4q1.8 1.4 3.6 0" />
      <path d="M30.2 27.4 24.4 29.6q-2.6 1-2.8 4l-.8 7.6M33.8 27.4l5.8 2.2q2.6 1 2.8 4l.8 7.6" />
      <path d="M25.2 33.6V43M38.8 33.6V43M25.2 43h13.6" />
      <circle cx="20.9" cy="42.8" r="1.6" />
      <circle cx="43.1" cy="42.8" r="1.6" />

      {/* Trousers and shoes */}
      <path d="M25.2 43l.8 12.4h5.2L32 47l.8 8.4H38l.8-12.4" />
      <ellipse cx="27.8" cy="57.8" rx="4.6" ry="2.4" />
      <ellipse cx="36.2" cy="57.8" rx="4.6" ry="2.4" />
    </svg>
  );
}
