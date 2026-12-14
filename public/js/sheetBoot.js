// Runs before the first body paint, so the original loading artwork never flashes.
if (new URLSearchParams(location.search).get('ui') === 'sheet') {
  document.documentElement.classList.add('sheet-mode');
  const early = document.createElement('style');
  early.textContent = '.sheet-mode body,.sheet-mode #boot{background:#fff!important}.sheet-mode .boot__hex,.sheet-mode .boot__text{display:none!important}';
  document.head.append(early);
  document.title = 'Workbook.xlsx';
  document.querySelector('meta[name="color-scheme"]').content = 'light';
  document.querySelector('meta[name="theme-color"]').content = '#217346';
  for (const icon of document.querySelectorAll('link[rel*="icon"], link[rel="manifest"]')) icon.remove();
  const icon = document.createElement('link');
  icon.rel = 'icon';
  icon.href = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="3" fill="#217346"/><path d="M7 8h18v16H7zM7 13h18M7 19h18M13 8v16M19 8v16" fill="none" stroke="white"/></svg>');
  document.head.append(icon);
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = '/css/screens/sheet.css';
  style.dataset.sheetStyle = '';
  document.head.append(style);
}
