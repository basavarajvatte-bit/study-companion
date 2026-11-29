export function applyTheme(t) {
  try { localStorage.setItem('sc-theme', t); } catch {}
  const dark = t === 'dark' || (t !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}
export function initTheme() {
  let t = 'system';
  try { t = localStorage.getItem('sc-theme') || 'system'; } catch {}
  applyTheme(t);
  matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', () => applyTheme((() => { try { return localStorage.getItem('sc-theme'); } catch { return 'system'; } })() || 'system'));
}
