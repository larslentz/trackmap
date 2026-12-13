import { CATEGORIES, CATEGORY_COLORS, type Lane, fmt, hexA, niceStep } from './track';

export function renderChartPNG(opts: {
  title: string;
  duration: number;
  lanes: Lane[];
  eventCount: number;
}): Promise<Blob | null> {
  const { title, duration, lanes, eventCount } = opts;
  const S = 2;
  const W = 1600;
  const labelW = 220;
  const padX = 48;
  const top = 168;
  const rowH = 30;
  const H = top + Math.max(1, lanes.length) * rowH + 70;
  const c = document.createElement('canvas');
  c.width = W * S;
  c.height = H * S;
  const g = c.getContext('2d')!;
  g.scale(S, S);
  const sans = "Figtree, 'Helvetica Neue', sans-serif";
  const mono = "'Space Mono', monospace";

  g.fillStyle = '#0D1015';
  g.fillRect(0, 0, W, H);
  g.fillStyle = '#FF7A26';
  g.fillRect(padX, 40, 4, 40);

  g.fillStyle = '#ECE6D8';
  g.font = `700 30px ${sans}`;
  g.fillText(title || 'Untitled Track', padX + 18, 66);
  g.fillStyle = '#8691A0';
  g.font = `400 13px ${mono}`;
  const date = new Date().toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
  g.fillText(`${fmt(duration)} TOTAL  ·  ${eventCount} EVENTS  ·  ${date.toUpperCase()}  ·  TRACK MAP`, padX + 18, 90);

  // legend
  let lx = padX;
  g.font = `600 12px ${sans}`;
  for (const cat of CATEGORIES) {
    g.fillStyle = CATEGORY_COLORS[cat];
    g.fillRect(lx, 116, 10, 10);
    g.fillStyle = '#B7BEC8';
    g.fillText(cat, lx + 16, 125);
    lx += g.measureText(cat).width + 40;
  }

  const x0 = padX + labelW;
  const x1 = W - padX;
  const X = (t: number) => x0 + (duration > 0 ? (t / duration) * (x1 - x0) : 0);
  const bottom = top + lanes.length * rowH;

  // grid
  const step = niceStep(duration, 14);
  g.font = `400 11px ${mono}`;
  g.textAlign = 'center';
  for (let t = 0; t <= duration + 0.001; t += step) {
    g.strokeStyle = '#1E242D';
    g.beginPath();
    g.moveTo(X(t) + 0.5, top - 6);
    g.lineTo(X(t) + 0.5, bottom);
    g.stroke();
    g.fillStyle = '#7C8796';
    g.fillText(fmt(t).replace(/\.0$/, ''), X(t), bottom + 22);
  }
  g.fillText(fmt(duration), x1, bottom + 40);
  g.textAlign = 'left';

  lanes.forEach((lane, i) => {
    const y = top + i * rowH;
    if (i % 2 === 0) {
      g.fillStyle = '#11151B';
      g.fillRect(padX, y, x1 - padX, rowH);
    }
    g.fillStyle = CATEGORY_COLORS[lane.category];
    g.fillRect(padX, y + 9, 3, rowH - 18);
    g.fillStyle = '#D9D3C5';
    g.font = `600 12.5px ${sans}`;
    let label = lane.label;
    while (g.measureText(label).width > labelW - 24 && label.length > 3) label = label.slice(0, -2);
    if (label !== lane.label) label += '…';
    g.fillText(label, padX + 12, y + rowH / 2 + 4.5);
    for (const e of lane.events) {
      const col = CATEGORY_COLORS[e.category];
      const cy = y + rowH / 2;
      if (e.endTime - e.startTime <= 0) {
        const x = X(e.startTime);
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(x, cy - 7);
        g.lineTo(x + 7, cy);
        g.lineTo(x, cy + 7);
        g.lineTo(x - 7, cy);
        g.closePath();
        g.fill();
        g.strokeStyle = '#0D1015';
        g.lineWidth = 1.5;
        g.stroke();
        g.lineWidth = 1;
        continue;
      }
      const bx = X(e.startTime);
      const bw = Math.max(2, X(e.endTime) - bx);
      g.fillStyle = hexA(col, 0.28);
      g.fillRect(bx, y + 6, bw, rowH - 12);
      g.fillStyle = col;
      g.fillRect(bx, y + 6, Math.min(3, bw), rowH - 12);
      g.strokeStyle = hexA(col, 0.9);
      g.strokeRect(bx + 0.5, y + 6.5, bw - 1, rowH - 13);
      g.font = `600 11px ${sans}`;
      const tw = g.measureText(e.name).width;
      if (tw + 14 < bw) {
        g.fillStyle = '#F3EEE2';
        g.fillText(e.name, bx + 8, cy + 4);
      }
    }
  });
  g.strokeStyle = '#2A313B';
  g.beginPath();
  g.moveTo(x0, bottom + 0.5);
  g.lineTo(x1, bottom + 0.5);
  g.stroke();

  return new Promise((r) => c.toBlob((b) => r(b), 'image/png'));
}
