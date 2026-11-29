// PDF + topic chooser used by Practice Tests and Flashcards.
import { h } from '../ui.js';
import { listDocuments, getHeadings } from '../docs.js';
import { topicsFromHeadings } from '../ai.js';

export async function topicPicker() {
  const docs = (await listDocuments()).filter((d) => d.index_status === 'ready');
  const docSel = h('select', {}, docs.map((d) => h('option', { value: d.id }, d.title)));
  const topSel = h('select', {});
  const fillTopics = async () => {
    const d = docs.find((x) => x.id === docSel.value);
    if (!d) { topSel.replaceChildren(); return; }
    const t = topicsFromHeadings(await getHeadings(d.id), d.page_count || 1);
    topSel.replaceChildren(h('option', { value: `1-${d.page_count}` }, `Poori PDF (p1–${d.page_count})`),
      ...t.map((x) => h('option', { value: `${x.page_from}-${x.page_to}` }, `${x.level > 1 ? '— ' : ''}${x.title} (p${x.page_from}–${x.page_to})`)));
  };
  docSel.addEventListener('change', fillTopics);
  await fillTopics();
  const value = () => {
    const [pf, pt] = (topSel.value || '1-1').split('-').map(Number);
    const d = docs.find((x) => x.id === docSel.value);
    return { document_id: docSel.value, doc: d, page_from: pf, page_to: pt, title: topSel.selectedOptions[0]?.textContent || '' };
  };
  const field = (l, el) => h('label', { class: 'field' }, h('span', {}, l), el);
  const el = docs.length ? h('div', {}, field('Kaunsi PDF', docSel), field('Kaunsa topic', topSel))
    : h('p', { class: 'muted' }, 'Pehle koi PDF upload karke "AI ke liye taiyaar" karo.', h('div', {}, h('a', { class: 'btn', href: '#/library' }, 'Library kholo')));
  return { el, value, empty: !docs.length };
}

// Split a long job into several AI calls (each call makes up to `per` items).
export async function inBatches(total, per, fn, onStep) {
  const out = [];
  let calls = 0, made = 0;
  while (made < total && calls < Math.ceil(total / per) + 2) {
    calls++;
    const r = await fn(Math.min(per, total - made));
    const got = r.length;
    out.push(...r); made += got;
    onStep?.(made, total);
    if (!got) break; // AI ne naya kuch nahi diya — material khatam
  }
  return out;
}
