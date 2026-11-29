import { h, fill, spinner, errorBox, badge, fmtBytes, fmtDate, toast } from '../ui.js';
import { getDocument, getPages, getHeadings, getPage, deleteDocument, signedUrl } from '../docs.js';
import { startJob, getJob, subscribe } from '../jobs.js';
import { progressBar } from './library.js';
import { readyNote } from './tutor.js';
import { speakButton } from '../speak.js';
import { visualPanel } from './visual.js';

export function documentView(ctx, id) {
  const root = h('div', {}, spinner());
  let un;
  const load = async () => {
    try {
      const [doc, pages, heads] = await Promise.all([getDocument(id), getPages(id), getHeadings(id)]);
      const running = getJob(id)?.state === 'running';
      const total = doc.page_count || pages.length;
      const missing = total ? total - pages.length : 0;
      const bad = pages.filter((p) => p.status === 'failed' || p.status === 'empty');

      const rerun = (ocr = true) => {
        startJob(id, { ocr, onDone: (r, e) => { toast(e ? e.message : 'Dobara padh liya', e ? 'bad' : 'good'); load(); } });
        load();
      };
      const open = async (n) => {
        const w = window.open('', '_blank');
        try { const u = await signedUrl(doc, n); if (w) w.location = u; else location.href = u; }
        catch (e) { w?.close(); toast(e.message, 'bad'); }
      };
      const del = async () => {
        if (!confirm(`"${doc.title}" aur uska sara data delete karein? Ye wapas nahi aayega.`)) return;
        try { await deleteDocument(doc); toast('Delete ho gaya', 'good'); location.hash = '#/library'; }
        catch (e) { toast(e.message, 'bad'); }
      };

      const stat = (n, l, k = '') => h('div', { class: `tile ${k}` }, h('div', { class: 'num' }, n), h('div', { class: 'muted small' }, l));
      fill(root, 
        h('a', { href: '#/library', class: 'muted small' }, '← Library'),
        h('div', { class: 'row between wrap' }, h('h1', {}, doc.title), badge(running ? 'processing' : doc.status)),
        h('p', { class: 'muted small' }, `${doc.file_name} · ${fmtBytes(doc.file_size)} · ${fmtDate(doc.created_at)}`),
        progressBar(id),
        doc.error && !running ? h('div', { class: 'card error' }, doc.error) : null,
        h('div', { class: 'tiles' },
          stat(total || '?', 'Total pages'), stat(doc.pages_text, 'Text pages', 'good'), stat(doc.pages_ocr, 'OCR pages', 'info'),
          stat(doc.pages_empty, 'Khaali pages'), stat(doc.pages_failed, 'Fail pages', doc.pages_failed ? 'bad' : ''),
          stat(doc.images_total, 'Images/diagrams')),
        missing > 0 && !running ? h('div', { class: 'card error' }, `${missing} page abhi padhe nahi gaye.`) : null,
        !running && doc.page_count ? readyNote(doc, load) : null,
        h('div', { class: 'row gap wrap' },
          doc.index_status === 'ready' ? h('a', { class: 'btn primary', href: `#/tutor/${id}` }, '🧑‍🏫 AI se padho') : null,
          h('button', { class: 'btn', onclick: () => open() }, 'Asli PDF kholo'),
          !running && (doc.status !== 'processed' || bad.length) ? h('button', { class: 'btn primary', onclick: () => rerun(true) },
            doc.status === 'uploaded' || missing > 0 ? 'Padhna shuru/jaari karo' : 'Fail pages dobara') : null,
          h('button', { class: 'btn danger', onclick: del, disabled: running }, 'Delete')),
        h('div', { class: 'card' }, h('h2', {}, `Chapters / Headings (${heads.length})`),
          heads.length ? h('ul', { class: 'outline' }, heads.map((x) =>
            h('li', { class: `lv${x.level}` }, h('a', { href: `#/doc/${id}/page/${x.page_number}` }, x.title, h('span', { class: 'muted small' }, ` · p${x.page_number}`)))))
            : h('p', { class: 'muted' }, 'Headings nahi mile. Phase 2 me AI chapters khud banayega.'),
          heads.length ? h('p', { class: 'muted small' }, heads[0].source === 'bookmark' ? 'Source: PDF bookmarks' : 'Source: bade font wali lines (andaza)') : null),
        h('div', { class: 'card' }, h('h2', {}, 'Har page ka haal'),
          h('p', { class: 'muted small' }, '🖼 = image/diagram hai · ▦ = table jaisa lagta hai (page kholo → "🖼 Diagram samjhao")'),
          h('div', { class: 'pagegrid' }, pages.map((p) => h('a', {
            href: `#/doc/${id}/page/${p.page_number}`, class: `pg ${p.status}`, title: p.error || `${p.char_count} akshar`,
          }, p.page_number, p.image_count ? ' 🖼' : '', p.table_hint ? ' ▦' : '')))));
      un?.(); un = subscribe(() => { if (!root.isConnected) return un(); const j = getJob(id); if (j && j.state !== 'running' && root.dataset.st !== j.state) { root.dataset.st = j.state; load(); } });
    } catch (e) { fill(root, errorBox(e.message, load)); }
  };
  load();
  return root;
}

export function pageView(ctx, id, n) {
  n = parseInt(n, 10);
  const root = h('div', {}, spinner());
  const reload = () => root.replaceWith(pageView(ctx, id, n));
  (async () => {
    try {
      const [doc, p] = await Promise.all([getDocument(id), getPage(id, n)]);
      const nav = h('div', { class: 'row between' },
        n > 1 ? h('a', { class: 'btn', href: `#/doc/${id}/page/${n - 1}` }, '← Pichla') : h('span'),
        h('span', { class: 'muted' }, `Page ${n} / ${doc.page_count ?? '?'}`),
        n < (doc.page_count || 0) ? h('a', { class: 'btn', href: `#/doc/${id}/page/${n + 1}` }, 'Agla →') : h('span'));
      fill(root, 
        h('a', { href: `#/doc/${id}`, class: 'muted small' }, `← ${doc.title}`), nav,
        !p ? h('div', { class: 'card error' }, 'Ye page abhi padha nahi gaya.') :
          h('div', { class: 'card' },
            h('div', { class: 'row gap wrap' }, badge(p.status), h('span', { class: 'muted small' },
              `${p.char_count} akshar · method: ${p.method}${p.ocr_confidence != null ? ` · OCR bharosa ${Math.round(p.ocr_confidence)}%` : ''}${p.image_count ? ` · ${p.image_count} image` : ''}`)),
            p.error ? h('p', { class: 'bad small' }, p.error) : null,
            p.ocr_confidence != null && p.ocr_confidence < 70 ? h('p', { class: 'warn small' }, 'OCR bharosa kam hai — kuch shabd galat ho sakte hain. Asli page se milao.') : null,
            p.image_count ? h('p', { class: 'muted small' }, 'Is page par image/diagram hai — neeche "🖼 Diagram samjhao" dabao.') : null,
            p.text ? h('div', { class: 'row', style: 'margin-top:.6rem' }, speakButton(() => p.text, 'Ye page suno')) : null,
            h('pre', { class: 'pagetext' }, p.text || '(koi text nahi)')),
        visualPanel(doc, p, reload),
        h('button', { class: 'btn', onclick: async () => {
          const w = window.open('', '_blank');
          try { const u = await signedUrl(doc, n); if (w) w.location = u; else location.href = u; }
          catch (e) { w?.close(); toast(e.message, 'bad'); } } }, 'Asli page dekho'));
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}
