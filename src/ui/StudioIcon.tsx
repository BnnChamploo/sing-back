import type { ReactNode } from 'react';

const paths = {
  headphones: <><path d="M4 14v-3a8 8 0 0 1 16 0v3"/><rect x="3.8" y="12" width="4" height="7" rx="1.6"/><rect x="16.2" y="12" width="4" height="7" rx="1.6"/></>,
  mic: <><rect x="9" y="3" width="6" height="12" rx="3"/><path d="M6 11v1a6 6 0 0 0 12 0v-1m-6 7v3m-3 0h6"/></>,
  keys: <><rect x="3" y="5.5" width="18" height="13" rx="1.6"/><path d="M7 6v7h2V6m5 0v7h2V6m-8 7v5m7-5v5"/></>,
  pitch: <><path d="M3 12h18m-9-6v12"/><rect x="15" y="8" width="3" height="8" rx="1.5" fill="currentColor" stroke="none"/></>,
  left: <path d="m14.5 6-6 6 6 6"/>,
  right: <path d="m9.5 6 6 6-6 6"/>,
  lock: <><rect x="5.5" y="10.5" width="13" height="10" rx="2"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5m-4 4v2"/></>,
  check: <path d="m5.5 12 4.2 4.3L19 7"/>,
  range: <><path d="M4 7h9m4 0h3M4 17h3m4 0h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></>,
} satisfies Record<string, ReactNode>;

export function StudioIcon({ name, size = 18 }: { name: keyof typeof paths; size?: number }) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">{paths[name]}</svg>;
}

export function StudioMark() {
  return <svg aria-hidden="true" width="36" height="29" viewBox="0 0 36 29" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
    <path d="M2 15h2m3-5v10m4-15v19M15 3v23m4-20v17m4-13v9m4-12v14m4-11v8m3-4v1"/>
  </svg>;
}
