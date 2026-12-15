import type { ReactNode } from 'react'

type IconName =
  | 'home'
  | 'search'
  | 'collection'
  | 'play'
  | 'pause'
  | 'previous'
  | 'next'
  | 'volume'
  | 'mute'
  | 'expand'
  | 'close'
  | 'queue'
  | 'queueAdd'
  | 'shuffle'
  | 'repeat'
  | 'repeatOne'
  | 'remove'
  | 'up'
  | 'down'
  | 'more'
  | 'heart'

const iconShapes: Record<IconName, ReactNode> = {
  home: <><path d="m3 10 9-7 9 7" /><path d="M5 9v11h14V9M9 20v-6h6v6" /></>,
  search: <><circle cx="10.8" cy="10.8" r="6.8" /><path d="m16 16 5 5" /></>,
  collection: <><path d="M4 5h16M4 10h16M4 15h11" /><path d="M4 20h8" /></>,
  play: <path d="M7 4.8v14.4L19 12 7 4.8Z" fill="currentColor" stroke="none" />,
  pause: <><path d="M8 5v14M16 5v14" strokeWidth="3" /></>,
  previous: <><path d="M6 5v14" strokeWidth="2.5" /><path d="m19 5-10 7 10 7V5Z" fill="currentColor" stroke="none" /></>,
  next: <><path d="M18 5v14" strokeWidth="2.5" /><path d="m5 5 10 7-10 7V5Z" fill="currentColor" stroke="none" /></>,
  volume: <><path d="M4 10v4h4l5 4V6l-5 4H4Z" /><path d="M16 9a5 5 0 0 1 0 6M18.5 6.5a9 9 0 0 1 0 11" /></>,
  mute: <><path d="M4 10v4h4l5 4V6l-5 4H4Z" /><path d="m17 9 5 6m0-6-5 6" /></>,
  expand: <><path d="M8 4H4v4M16 4h4v4M4 16v4h4M20 16v4h-4" /></>,
  close: <><path d="m6 6 12 12M18 6 6 18" /></>,
  queue: <><path d="M4 6h12M4 11h12M4 16h8" /><path d="m17 16 4 3-4 3v-6Z" fill="currentColor" stroke="none" /></>,
  queueAdd: <><path d="M4 6h12M4 11h12M4 16h7" /><path d="M18 14v7m-3.5-3.5h7" /></>,
  shuffle: <><path d="m4 7 3 0c4 0 6 10 10 10h3" /><path d="m17 14 3 3-3 3M4 17h3c1.3 0 2.4-1.3 3.4-3M14 7h3m-3-3 3 3-3 3" /></>,
  repeat: <><path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" /></>,
  repeatOne: <><path d="m17 2 4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3" /><path d="M11 10h2v5" /></>,
  remove: <><path d="M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m3 4v5m6-5v5" /></>,
  up: <path d="m6 14 6-6 6 6" />,
  down: <path d="m6 10 6 6 6-6" />,
  more: <><circle cx="5" cy="12" r="1" fill="currentColor" /><circle cx="12" cy="12" r="1" fill="currentColor" /><circle cx="19" cy="12" r="1" fill="currentColor" /></>,
  heart: <path d="M20.8 8.7c0 4.3-8.8 10-8.8 10s-8.8-5.7-8.8-10A4.7 4.7 0 0 1 12 6.1a4.7 4.7 0 0 1 8.8 2.6Z" />,
}

export function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {iconShapes[name]}
    </svg>
  )
}
