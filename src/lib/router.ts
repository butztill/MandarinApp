import { useSyncExternalStore } from 'react';

function current() {
  return window.location.hash.replace(/^#/, '') || '/';
}

function subscribe(l: () => void) {
  window.addEventListener('hashchange', l);
  return () => window.removeEventListener('hashchange', l);
}

export function useRoute(): string[] {
  const path = useSyncExternalStore(subscribe, current);
  return path.split('/').filter(Boolean).map(decodeURIComponent);
}

export function navigate(path: string, replace = false) {
  const target = '#' + path;
  if (replace) window.location.replace(target);
  else window.location.hash = path;
}

export function back(fallback = '/') {
  if (window.history.length > 1) window.history.back();
  else navigate(fallback, true);
}
