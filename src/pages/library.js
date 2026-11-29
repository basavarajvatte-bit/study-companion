import { h, fill, spinner, errorBox, badge, fmtBytes, fmtDate, toast } from '../ui.js';
import { listDocuments, uploadPdf } from '../docs.js';
import { startJob, subscribe, getJob } from '../jobs.js';
import { MAX_BYTES } from '../pdf/analyze.js';

export function progressBar(docId) {
  const bar = h('div', { class: 'bar' }, h('i'));
  const txt = h('div', { class: 'muted small' });
  const wrap = h('div', { class: 'progress' }, bar, txt);
  const paint = () => {
    const j = getJob(docId);
    if (!j) { wrap.hidden = true; return; }
    wrap.hidden = j.state === 'done';
    bar.firstChild.style.width = j.total ? `${Math.round((j.done / j.total) * 100)}%` : '3%';
    txt.textContent = j.msg;
    wrap.classList.toggle('err', j.state === 'error');
  };
  paint();
  const un = subscribe(() => { if (!wrap.isConnected) return un(); paint(); });
  return wrap;
}

export function libraryView(ctx) {
  const listBox = h('div', {}, spinner());
  const file = h('input', { type: 'file', accept: 'application/pdf,.pdf', class: 'file' });
  const title = h('input', { type: 'text', placeholder: 'Naam (jaise: Obstetrics – Dutta)', maxlength: 200 });
  const ocr = h('input', { type: 'checkbox', checked: true, id: 'ocr' });
  const btn = h('button', { class: 'btn primary', type: 'submit' }, 'Upload karo');
  const info = h('p', { class: 'muted small' }, `Sirf PDF, max ${fmtBytes(MAX_BYTES)}. Scanned pages ka OCR phone/iPad par hi hota hai — app khula rakho.`);

  const loadList = async () => {
    try {
      const docs = await listDocuments();
      fill(listBox, docs.length ? h('ul', { class: 'list' }, docs.map((d) =>
        h('li', {}, h('a', { href: `#/doc/${d.id}` },
          h('div', { class: 'row between' }, h('b', {}, d.title), badge(getJob(d.id)?.state === 'running' ? 'processing' : d.status)),
          h('div', { class: 'muted small' }, `${d.page_count ?? '?'} pages · ${fmtBytes(d.file_size)} · ${fmtDate(d.created_at)}`),
          d.pages_failed ? h('div', { class: 'bad small' }, `${d.pages_failed} page fail`) : null,
          progressBar(d.id)))))
        : h('p', { class: 'muted' }, 'Library khaali hai. Upar se pehli PDF daalo.'));
    } catch (e) { fill(listBox, errorBox(e.message, loadList)); }
  };

  const submit = async (e) => {
    e.preventDefault();
    const f = file.files[0];
    if (!f) return toast('Pehle PDF chuno', 'bad');
    btn.disabled = true; btn.textContent = 'Upload ho raha hai…';
    try {
      const id = await uploadPdf(f, title.value.trim(), ctx.user.id);
      toast('Upload ho gaya. Ab padh raha hoon…', 'good');
      startJob(id, { file: f, ocr: ocr.checked, onDone: (r, err) => {
        if (err) toast('Processing fail: ' + err.message, 'bad');
        else toast(r.status === 'processed' ? 'PDF poori padh li ✅' : `PDF padhi, par ${r.pages_failed} page fail`, r.status === 'processed' ? 'good' : 'bad');
        loadList();
      } });
      file.value = ''; title.value = '';
      loadList();
    } catch (err) { toast(err.message, 'bad'); }
    btn.disabled = false; btn.textContent = 'Upload karo';
  };

  loadList();
  return h('div', {},
    h('h1', {}, 'My Library'),
    h('form', { class: 'card', onsubmit: submit },
      h('h2', {}, 'Nayi PDF daalo'), file, title,
      h('label', { class: 'row gap small', for: 'ocr' }, ocr, 'Scanned pages ka OCR karo (dheema, par zaroori)'),
      btn, info),
    h('div', { class: 'card' }, h('h2', {}, 'Meri PDFs'), listBox));
}
