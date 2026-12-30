// 화면 설정은 이 브라우저에만 저장한다
const KEY = 'tlw-dark';

export function isDark(): boolean {
  try { return localStorage.getItem(KEY) === '1'; } catch { return false; }
}

export function applyTheme(dark: boolean) {
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

export function saveDark(dark: boolean) {
  applyTheme(dark);
  try { localStorage.setItem(KEY, dark ? '1' : '0'); } catch { /* 저장이 막힌 브라우저에서는 이번만 적용 */ }
}
