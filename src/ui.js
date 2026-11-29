// Tiny DOM helpers (no framework, no build step).
export function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(Infinity)) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function toast(msg, kind = 'info') {
  const t = h('div', { class: `toast ${kind}`, role: 'status' }, msg);
  document.body.append(t);
  setTimeout(() => t.classList.add('show'), 10);
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 300); }, 3500);
}

export const fmtBytes = (b) => b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`;
export const fmtDate = (d) => new Date(d).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export const STATUS = {
  uploaded: ['Upload hua', 'muted'], processing: ['Padh raha hai', 'warn'], processed: ['Poora padha', 'good'],
  partial: ['Kuch page fail', 'bad'], failed: ['Fail', 'bad'],
  ok: ['Text', 'good'], ocr: ['OCR', 'info'], empty: ['Khaali', 'muted'],
};
export const badge = (s) => { const [t, k] = STATUS[s] || [s, 'muted']; return h('span', { class: `badge ${k}` }, t); };

export function spinner(text = 'Load ho raha hai…') { return h('div', { class: 'loading' }, h('span', { class: 'spin' }), text); }
export function errorBox(msg, retry) {
  return h('div', { class: 'card error' }, h('b', {}, 'Gadbad hui: '), msg, retry && h('div', {}, h('button', { class: 'btn', onclick: retry }, 'Dobara try karo')));
}

// replaceChildren that ignores null/false (conditional sections)
export function fill(el, ...kids) { el.replaceChildren(...kids.flat().filter((k) => k != null && k !== false)); return el; }
