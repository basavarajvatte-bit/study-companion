// 🕸 Knowledge graph: concepts + connections, coloured by how well you know that topic.
import { h, fill, spinner, errorBox, toast } from '../ui.js';
import { topicPicker } from './picker.js';
import { callPlus, loadGraph } from '../plus.js';
import { loadPerformance } from '../perfdata.js';
import { topicIndex } from '../analytics.js';
import { studyTopic, practiceTopic, statusBadge } from './performance.js';
import { layout } from '../graphlayout.js';

const REL = { causes: 'kaaran banta hai', leads_to: 'le jaata hai', part_of: 'hissa hai', prerequisite: 'pehle samjho', treats: 'ilaaj karta hai',
  diagnosed_by: 'pehchaan hoti hai', feature_of: 'lakshan hai', related: 'juda hai', contrast: 'farq hai' };
const COLOR = { weak: 'var(--bad)', forgotten: 'var(--warn)', strong: 'var(--good)', learning: 'var(--info)', new: 'var(--muted)' };
const NS = 'http://www.w3.org/2000/svg';
const svgEl = (t, a = {}) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(a)) e.setAttribute(k, v); return e; };

// #/graph
export function graphView() {
  const root = h('div', {}, spinner());
  (async () => {
    try {
      const [pick, perf] = await Promise.all([topicPicker(), loadPerformance()]);
      if (pick.empty) { fill(root, h('h1', {}, '🕸 Knowledge Graph'), h('div', { class: 'card' }, pick.el)); return; }
      const stage = h('div', { class: 'graphwrap' });
      const panel = h('div', { class: 'card', hidden: true });
      const status = h('p', { class: 'small muted' });
      const findTopic = topicIndex(perf.topics);
      const statByKey = new Map(perf.stats.map((s) => [s.key, s]));

      const draw = async () => {
        const { document_id } = pick.value();
        fill(stage, spinner());
        const { concepts, links } = await loadGraph(document_id);
        if (!concepts.length) { fill(stage, h('p', { class: 'muted' }, 'Is PDF ka graph abhi nahi bana. Upar topic chun ke "Graph banao" dabao.')); return; }
        const W = Math.min(820, 360 + concepts.length * 30), H = Math.min(1100, 320 + concepts.length * 26);
        const pos = layout(concepts, links, W, H);
        const at = new Map(concepts.map((c, i) => [c.id, pos[i]]));
        const svg = svgEl('svg', { viewBox: `0 0 ${W} ${H}`, class: 'graph', role: 'img', 'aria-label': 'Concept map' });
        const defs = svgEl('defs'); const mk = svgEl('marker', { id: 'arr', viewBox: '0 0 10 10', refX: '22', refY: '5', markerWidth: '6', markerHeight: '6', orient: 'auto-start-reverse' });
        mk.append(svgEl('path', { d: 'M0,0 L10,5 L0,10 z', fill: 'var(--muted)' })); defs.append(mk); svg.append(defs);
        for (const l of links) {
          const a = at.get(l.from_id), b = at.get(l.to_id); if (!a || !b) continue;
          svg.append(svgEl('line', { x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: `edge ${l.relation === 'prerequisite' ? 'pre' : ''}`, 'marker-end': 'url(#arr)' }));
        }
        const show = (c) => {
          const t = findTopic(document_id, c.page_number);
          const st = t ? statByKey.get(t.key) : null;
          const out = links.filter((l) => l.from_id === c.id), inn = links.filter((l) => l.to_id === c.id);
          const name = (id) => concepts.find((x) => x.id === id)?.name ?? '?';
          panel.hidden = false;
          fill(panel, h('div', { class: 'row between wrap' }, h('h2', {}, c.name, c.high_yield ? ' ⭐' : ''), st ? statusBadge(st.status) : null),
            h('p', {}, c.summary || ''),
            inn.filter((l) => l.relation === 'prerequisite').length ? h('p', { class: 'small' }, h('b', {}, '📌 Pehle ye samjho: '), inn.filter((l) => l.relation === 'prerequisite').map((l) => name(l.from_id)).join(', ')) : null,
            out.length ? h('ul', { class: 'small' }, out.map((l) => h('li', {}, `${c.name} → ${REL[l.relation] || l.relation} → `, h('b', {}, name(l.to_id))))) : null,
            inn.filter((l) => l.relation !== 'prerequisite').length ? h('ul', { class: 'small' }, inn.filter((l) => l.relation !== 'prerequisite').map((l) => h('li', {}, h('b', {}, name(l.from_id)), ` → ${REL[l.relation] || l.relation} → ${c.name}`))) : null,
            h('div', { class: 'row gap wrap' },
              c.page_number ? h('a', { class: 'chip', href: `#/doc/${document_id}/page/${c.page_number}` }, `p${c.page_number}`) : null,
              t ? h('button', { class: 'speak', onclick: (e) => studyTopic({ ...t }, e.currentTarget) }, 'Padho') : null,
              t ? h('button', { class: 'speak', onclick: (e) => practiceTopic({ ...t }, e.currentTarget) }, 'Practice') : null));
          panel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        };
        concepts.forEach((c, i) => {
          const t = findTopic(document_id, c.page_number);
          const st = t ? statByKey.get(t.key)?.status : null;
          const g = svgEl('g', { class: 'node', tabindex: '0', role: 'button', 'aria-label': c.name });
          g.append(svgEl('circle', { cx: pos[i].x, cy: pos[i].y, r: c.high_yield ? 13 : 9, fill: COLOR[st] || 'var(--pri)' }));
          const tx = svgEl('text', { x: pos[i].x, y: pos[i].y - 16, 'text-anchor': 'middle' }); tx.textContent = c.name.length > 22 ? c.name.slice(0, 21) + '…' : c.name;
          g.append(tx);
          g.addEventListener('click', () => show(c));
          g.addEventListener('keydown', (e) => { if (e.key === 'Enter') show(c); });
          svg.append(g);
        });
        fill(stage, svg, h('p', { class: 'muted small' }, `${concepts.length} concepts, ${links.length} connections · laal = kamzor, peela = bhool rahe, hara = mazboot, neela = seekh rahe, grey = shuru nahi · ⭐ bada gola = high-yield · dotted = "pehle samjho"`));
      };
      const build = async (btn) => {
        const p = pick.value(); btn.disabled = true; status.textContent = 'AI concepts aur unke connection dhoondh raha hai… (20–40 sec)';
        try { const r = await callPlus({ action: 'graph', document_id: p.document_id, page_from: p.page_from, page_to: p.page_to }); status.textContent = `✅ ${r.concepts} concepts, ${r.links} connections jude.`; await draw(); }
        catch (e) { status.textContent = ''; toast(e.message, 'bad'); }
        btn.disabled = false;
      };
      pick.el.querySelector('select')?.addEventListener('change', () => { panel.hidden = true; draw(); });
      fill(root, h('h1', {}, '🕸 Knowledge Graph'),
        h('div', { class: 'card' }, pick.el, h('button', { class: 'btn primary', onclick: (e) => build(e.currentTarget) }, 'Is topic ka graph banao / badhao'), status,
          h('p', { class: 'muted small' }, 'Har topic ke liye ek baar banao — naye concepts purane graph me jud jaate hain.')),
        stage, panel);
      draw();
    } catch (e) { fill(root, errorBox(e.message)); }
  })();
  return root;
}
