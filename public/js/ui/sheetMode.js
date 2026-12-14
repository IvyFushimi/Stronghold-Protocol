// An opt-in presentation only; no match rules or persisted user preferences change.
export const sheetMode = typeof location !== 'undefined' && new URLSearchParams(location.search).get('ui') === 'sheet';

if (sheetMode && typeof document !== 'undefined') {
  document.documentElement.classList.add('sheet-mode');
  const link = document.querySelector('[data-sheet-style]') || document.createElement('link');
  link.rel = 'stylesheet';
  link.href = '/css/screens/sheet.css';
  document.head.append(link);
}
