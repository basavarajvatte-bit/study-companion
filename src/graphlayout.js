// Pure force-directed layout for the knowledge graph (unit-tested).
/** Simple force-directed layout (deterministic start, ~300 steps). Exported for tests. */
export function layout(nodes, edges, W = 800, H = 600) {
  const N = nodes.length;
  const pos = nodes.map((_, i) => ({ x: W / 2 + Math.cos((i / N) * 2 * Math.PI) * W * 0.35, y: H / 2 + Math.sin((i / N) * 2 * Math.PI) * H * 0.35, vx: 0, vy: 0 }));
  const idx = new Map(nodes.map((n, i) => [n.id, i]));
  const E = edges.map((e) => [idx.get(e.from_id), idx.get(e.to_id)]).filter(([a, b]) => a != null && b != null);
  const k = Math.sqrt((W * H) / Math.max(1, N)) * 0.45;
  for (let it = 0; it < 300; it++) {
    const t = 1 - it / 300;
    for (let i = 0; i < N; i++) for (let j = i + 1; j < N; j++) {
      let dx = pos[i].x - pos[j].x, dy = pos[i].y - pos[j].y; const d = Math.hypot(dx, dy) || 0.01;
      const f = (k * k) / d / d; dx *= f; dy *= f;
      pos[i].vx += dx; pos[i].vy += dy; pos[j].vx -= dx; pos[j].vy -= dy;
    }
    for (const [a, b] of E) {
      let dx = pos[a].x - pos[b].x, dy = pos[a].y - pos[b].y; const d = Math.hypot(dx, dy) || 0.01;
      const f = d / k; dx *= f * 0.05; dy *= f * 0.05;
      pos[a].vx -= dx; pos[a].vy -= dy; pos[b].vx += dx; pos[b].vy += dy;
    }
    for (const p of pos) {
      p.vx += (W / 2 - p.x) * 0.002; p.vy += (H / 2 - p.y) * 0.002;
      const sp = Math.hypot(p.vx, p.vy) || 1, lim = 12 * t + 0.5;
      p.x += (p.vx / sp) * Math.min(sp, lim); p.y += (p.vy / sp) * Math.min(sp, lim);
      p.x = Math.max(60, Math.min(W - 60, p.x)); p.y = Math.max(30, Math.min(H - 30, p.y));
      p.vx *= 0.5; p.vy *= 0.5;
    }
  }
  return pos.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) }));
}

