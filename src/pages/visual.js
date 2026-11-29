// Diagram explainer + AI re-read panel shown on a PDF page.
import { h, fill, spinner, toast } from '../ui.js';
import { md } from '../md.js';
import { callPlus, pageJpeg, getVisual, imageUrl } from '../plus.js';
import { speakButton } from '../speak.js';

function explanationView(v) {
  const e = v.explanation || {};
  const spoken = [e.title, e.summary, e.structures?.map((s) => `${s.name}: ${s.explanation}`).join('. '), e.clinical_relevance].filter(Boolean).join('. ');
  const img = h('img', { class: 'pageimg', alt: `Page ${v.page_number} ki image` });
  imageUrl(v.image_path).then((u) => { if (u) img.src = u; else img.remove(); });
  return h('div', {},
    img,
    !e.has_diagram ? h('p', { class: 'muted small' }, 'AI ko is page par koi diagram nahi dikha.') : null,
    e.title ? h('h3', {}, e.title) : null,
    e.summary ? md(e.summary) : null,
    e.visible_labels?.length ? h('p', { class: 'small' }, h('b', {}, 'Image me saaf padhe gaye labels: '), e.visible_labels.join(', ')) : null,
    e.structures?.length ? h('ul', {}, e.structures.map((s) => h('li', {}, h('b', {}, s.name + ': '), s.explanation))) : null,
    e.clinical_relevance ? h('div', { class: 'qbox small' }, h('b', {}, '🩺 Clinical: '), e.clinical_relevance) : null,
    e.uncertain?.length ? h('div', { class: 'extra small' }, h('b', {}, '⚠️ AI ko pakka nahi (asli image me khud dekho): '), e.uncertain.join('; ')) : null,
    h('div', { class: 'row between wrap msgfoot' }, h('span', { class: 'muted small' }, `AI: ${v.model || ''}`), speakButton(spoken)));
}

export function visualPanel(doc, p, onTextChanged) {
  if (!p) return null;
  const lowOcr = p.status === 'empty' || p.status === 'failed' || (p.method === 'ocr' && (p.ocr_confidence == null || p.ocr_confidence < 70)) || p.char_count < 30;
  if (!p.image_count && !p.table_hint && !lowOcr) return null;
  const body = h('div', {}, spinner('Dekh raha hoon…'));
  const status = h('p', { class: 'small muted' });
  const run = async (mode, btn) => {
    btn.disabled = true;
    try {
      status.textContent = 'Page ki photo bana raha hoon…';
      const image = await pageJpeg(doc, p.page_number);
      status.textContent = mode === 'ocr' ? 'AI page dobara padh raha hai… (10–30 sec)' : 'AI diagram samajh raha hai… (10–30 sec)';
      const r = await callPlus({ action: 'vision', mode, document_id: doc.id, page_number: p.page_number, image });
      if (mode === 'ocr') {
        status.textContent = `✅ Page dobara padh liya${r.unclear ? ` (${r.unclear} jagah saaf nahi tha)` : ''}. AI memory bhi update ho gayi.`;
        toast('Page ka text sudhar gaya', 'good'); onTextChanged?.();
      } else {
        status.textContent = r.questions_saved ? `✅ Samjha diya. Is diagram se ${r.questions_saved} sawal bhi Practice Tests me jud gaye.` : '✅ Samjha diya.';
        fill(body, explanationView({ ...r, page_number: p.page_number, explanation: r.explanation, model: r.model }));
      }
    } catch (e) { status.textContent = ''; toast(e.message, 'bad'); }
    btn.disabled = false;
  };
  const explainBtn = h('button', { class: 'btn primary', onclick: (e) => run('explain', e.currentTarget) }, '🖼 Diagram samjhao');
  const ocrBtn = lowOcr ? h('button', { class: 'btn', onclick: (e) => run('ocr', e.currentTarget) }, '🔍 AI se page dobara padho') : null;
  getVisual(doc.id, p.page_number).then((v) => {
    fill(body, v ? explanationView(v) : null);
    if (v) explainBtn.textContent = '🔄 Dobara samjhao';
  }).catch(() => fill(body));
  return h('div', { class: 'card' }, h('h2', {}, '🖼 Image / Diagram'),
    h('p', { class: 'muted small' }, lowOcr ? 'Is page ka text theek se nahi padha gaya ya isme image hai. AI page ki photo dekh kar madad kar sakta hai.' : 'Is page par image/diagram/table hai.'),
    h('div', { class: 'row gap wrap' }, p.image_count || p.table_hint ? explainBtn : null, ocrBtn, !(p.image_count || p.table_hint) && !ocrBtn ? explainBtn : null),
    status, body);
}
