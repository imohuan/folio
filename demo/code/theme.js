/* A tiny theme helper used by the demo folder. */

const STORAGE_KEY = 'folio.theme';

export function readTheme() {
  const saved = localStorage.getItem(STORAGE_KEY);
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  localStorage.setItem(STORAGE_KEY, theme);
  return theme;
}

export function toggleTheme(current) {
  return applyTheme(current === 'dark' ? 'light' : 'dark');
}

export function onSystemChange(callback) {
  const query = window.matchMedia('(prefers-color-scheme: dark)');
  const handler = (event) => callback(event.matches ? 'dark' : 'light');
  query.addEventListener('change', handler);
  return () => query.removeEventListener('change', handler);
}
