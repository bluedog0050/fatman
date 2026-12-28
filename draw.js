// 貼文圖：1080×1350 畫布
import { NUTRIENTS, dayNumber, dayText, md, kg, fmt, signed, change, progress, weightSeries, gap, diffDays, addDays, kcalPassed, streakPassed } from './core.js';

const W = 1080, H = 1350, X = 56, IW = W - X * 2;
const BLUE = '#2F5BD8', RED = '#D93A2B', GREEN = '#1E7B3A', INK = '#1B1B19', GREY = '#5E5C57', TRACK = '#E6E6E6', BG = '#F3F1EC';
const DAILY = { main: BLUE, num: BLUE, change: RED, track: TRACK };
// 每週：米黃底、白卡片、黃色重點、深咖啡字
const WEEKLY = { bg: '#F7E8C3', card: '#FFFFFF', main: '#F4B93A', num: '#4A3412', change: '#B8500A', track: '#F5ECD7', ink: '#4A3412', soft: '#7A5B23' };
const TC = '"PingFang TC", "Noto Sans TC", "Microsoft JhengHei", "WenQuanYi Zen Hei", sans-serif';
const tc = (px, w = 400) => `${w} ${px}px ${TC}`;
const sg = (px) => `700 ${px}px "Space Grotesk", ${TC}`;

function text(c, s, x, y, font, color = INK, align = 'left', spacing = 0) {
  c.font = font; c.fillStyle = color; c.textAlign = align;
  if ('letterSpacing' in c) c.letterSpacing = spacing + 'px';
  c.fillText(s, x, y);
  const w = c.measureText(s).width;
  if ('letterSpacing' in c) c.letterSpacing = '0px';
  return w;
}
function box(c, x, y, w, h, r, color) {
  c.beginPath(); c.roundRect(x, y, w, h, r); c.fillStyle = color; c.fill();
}
function bar(c, x, y, w, h, pct, pal = DAILY) {
  box(c, x, y, w, h, h / 2, pal.track);
  if (pct > 0) box(c, x, y, Math.max(h, w * Math.min(1, pct)), h, h / 2, pal.main);
}
function mark(c, x, y, ok, color) {
  c.beginPath();
  if (ok) { c.moveTo(x + 2, y + 13); c.lineTo(x + 9, y + 21); c.lineTo(x + 24, y + 4); }
  else { c.moveTo(x + 4, y + 4); c.lineTo(x + 22, y + 22); c.moveTo(x + 22, y + 4); c.lineTo(x + 4, y + 22); }
  c.strokeStyle = color; c.lineWidth = 5.5; c.lineCap = c.lineJoin = 'round'; c.stroke();
}
async function canvas(bg = BG) {
  await document.fonts.load('700 40px "Space Grotesk"');
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = bg; c.fillRect(0, 0, W, H);
  return [cv, c];
}
const toBlob = (cv, type) => new Promise((res, rej) =>
  cv.toBlob((b) => (b ? res(b) : rej(new Error('圖片產生失敗'))), type, 0.93));

function header(c, s, date, sub) {
  text(c, '增重日記' + sub, X, 90, tc(36, 700), GREY, 'left', 5);
  text(c, 'DAY ' + dayText(dayNumber(s, date)), X, 196, sg(112), INK, 'left', -3);
  text(c, md(date), W - X, 192, sg(44), INK, 'right');
}

function chart(c, s, days, series, x, y, w, h) {
  const { pts, from, to } = series;
  if (!pts.length) { text(c, '還沒有體重紀錄', x + w / 2, y + h / 2, tc(32), GREY, 'center'); return; }
  const vals = pts.flatMap((p) => [p.w, p.avg]);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  // 三條格線，間距取 0.2 的倍數，讓刻度是整齊的一位小數
  let step = 0.4, base;
  for (;;) { base = Math.floor(lo / step + 1e-9) * step; if (base + step * 2 >= hi - 1e-9) break; step = Math.round((step + 0.2) * 10) / 10; }
  const gx = x + 74, x0 = gx + 26, x1 = x + w - 24, y0 = y + h - 48, y1 = y + 14;
  const span = diffDays(from, to);
  const px = (d) => (span ? x0 + (diffDays(from, d) / span) * (x1 - x0) : (x0 + x1) / 2);
  const py = (v) => y0 - ((v - base) / (step * 2)) * (y0 - y1);
  for (let i = 0; i < 3; i++) {
    const v = base + step * i;
    c.beginPath(); c.moveTo(gx, py(v)); c.lineTo(x + w, py(v)); c.strokeStyle = TRACK; c.lineWidth = 2; c.stroke();
    text(c, v.toFixed(1), x, py(v) + 10, sg(27), GREY);
  }
  const ticks = Math.min(span, 6);
  for (let i = 0; i <= ticks; i++) {
    const d = addDays(from, ticks ? Math.round((span * i) / ticks) : 0);
    text(c, md(d), px(d), y + h - 6, sg(27), GREY, 'center');
  }
  const line = (k, color, lw, dash) => {
    c.beginPath(); pts.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](px(p.date), py(p[k])));
    c.strokeStyle = color; c.lineWidth = lw; c.lineJoin = c.lineCap = 'round'; c.setLineDash(dash); c.stroke(); c.setLineDash([]);
  };
  line('w', BLUE, 6, []);
  line('avg', '#8A8780', 5, [3, 12]);
  // 連續達標的區段疊上紅線
  pts.forEach((p, i) => {
    const q = pts[i - 1];
    if (!q || !streakPassed(s, days, q.date, p.date)) return;
    c.beginPath(); c.moveTo(px(q.date), py(q.w)); c.lineTo(px(p.date), py(p.w));
    c.strokeStyle = RED; c.lineWidth = 6; c.stroke();
  });
  // 點太多時只畫達標日和最後一天
  const many = pts.length > 14;
  pts.forEach((p, i) => {
    const last = i === pts.length - 1, ok = kcalPassed(s, days.get(p.date));
    if (many && !last && !ok) return;
    c.beginPath(); c.arc(px(p.date), py(p.w), last ? 13 : many ? 6 : 9, 0, 7); c.fillStyle = ok ? RED : BLUE; c.fill();
  });
}

function weightBlock(c, s, w, y, label, sizes, pal = DAILY) {
  const ix = X + 40, iw = IW - 80;
  text(c, label, ix, y + sizes.label, tc(sizes.labelPx, 700), pal.num);
  let x = ix + text(c, kg(w), ix, y + sizes.num, sg(sizes.numPx), pal.num) + 14;
  x += text(c, 'kg', x, y + sizes.num, tc(42, 700), pal.num) + 14;
  const ch = change(s, w);
  if (ch != null) text(c, `（${signed(ch)} kg）`, x, y + sizes.num, sg(sizes.chPx), pal.change);
  const p = progress(s, w);
  text(c, '距離目標', ix, y + sizes.prog, tc(sizes.progPx), pal.num);
  if (p) text(c, `${Math.round(p.pct * 100)}% · 還差 ${kg(p.left)} kg`, ix + iw, y + sizes.prog, tc(sizes.progPx, 700), pal.num, 'right');
  bar(c, ix, y + sizes.prog + 16, iw, sizes.barH, p ? Math.max(0.02, p.pct) : 0, pal);
  const ey = y + sizes.prog + 16 + sizes.barH + sizes.progPx + 2;
  text(c, kg(s.startWeight), ix, ey, sg(sizes.progPx - 2), pal.num);
  text(c, kg(s.goalWeight), ix + iw, ey, sg(sizes.progPx - 2), pal.num, 'right');
}

export async function drawDaily(s, days, d, range) {
  const [cv, c] = await canvas();
  header(c, s, d.date, '');
  box(c, X, 242, IW, 378, 32, '#fff');
  weightBlock(c, s, d.weight, 242, '今日空腹體重', { label: 68, labelPx: 38, num: 190, numPx: 124, chPx: 54, prog: 257, progPx: 34, barH: 32 });

  box(c, X, 644, IW, 353, 32, '#fff');
  const ix = X + 40, iw = IW - 80;
  text(c, '體重曲線', ix, 712, tc(38, 700));
  c.lineCap = 'round';
  const avgW = text(c, '7 日平均', ix + iw, 712, tc(28), GREY, 'right');
  let lx = ix + iw - avgW - 12;
  c.beginPath(); c.moveTo(lx - 34, 702); c.lineTo(lx, 702); c.setLineDash([3, 12]); c.strokeStyle = '#8A8780'; c.lineWidth = 5; c.stroke(); c.setLineDash([]);
  lx -= 60;
  const dw = text(c, '每日', lx, 712, tc(28), GREY, 'right');
  c.beginPath(); c.moveTo(lx - dw - 46, 702); c.lineTo(lx - dw - 12, 702); c.strokeStyle = BLUE; c.lineWidth = 6; c.stroke();
  lx -= dw + 72;
  const kw = text(c, '熱量達標', lx, 712, tc(28), GREY, 'right');
  c.beginPath(); c.arc(lx - kw - 21, 702, 9, 0, 7); c.fillStyle = RED; c.fill();
  chart(c, s, days, weightSeries(days, d.date, range), ix, 738, iw, 236);

  box(c, X, 1021, IW, 281, 32, '#fff');
  NUTRIENTS.forEach((n, i) => {
    const y = 1088 + i * 59, v = d[n.key], t = s.targets[n.key], g = gap(v, t);
    text(c, n.label, ix, y, tc(36, 700));
    bar(c, ix + 126, y - 28, 256, 30, v != null && t ? v / t : 0);
    const unit = `${t != null ? ` / ${fmt(t)}` : ''} ${n.unit}`;
    const uw = text(c, unit, ix + 694, y, tc(32), GREY, 'right');
    text(c, fmt(v), ix + 694 - uw, y, sg(32), INK, 'right');
    if (g) {
      const col = g.ok ? BLUE : GREEN;
      mark(c, ix + iw - 26, y - 24, g.ok, col);
      text(c, g.exact ? '達標' : `${g.ok ? '超出' : '差'} ${fmt(g.amount)}`, ix + iw - 36, y, tc(33, 700), col, 'right');
    }
  });
  return toBlob(cv, 'image/png');
}

function fit(c, s, max) {
  if (c.measureText(s).width <= max) return s;
  const a = [...s];
  while (a.length && c.measureText(a.join('') + '…').width > max) a.pop();
  return a.join('') + '…';
}
async function load(blob) {
  const img = new Image(), url = URL.createObjectURL(blob);
  img.src = url;
  try { await img.decode(); } finally { URL.revokeObjectURL(url); }
  return img;
}

// photos: [{ blob, caption }]，最多 4 張
export async function drawMeals(s, date, photos, page, pages) {
  const [cv, c] = await canvas();
  header(c, s, date, ' · 今天吃了' + (pages > 1 ? ` ${page}/${pages}` : ''));
  const top = 242, h = H - 48 - top, g = 20, hw = (IW - g) / 2, hh = (h - g) / 2, n = photos.length;
  const cells = n === 1 ? [[0, 0, IW, h]]
    : n === 2 ? [[0, 0, IW, hh], [0, hh + g, IW, hh]]
    : [[0, 0, hw, hh], [hw + g, 0, hw, hh], [0, hh + g, n === 3 ? IW : hw, hh], [hw + g, hh + g, hw, hh]];
  for (let i = 0; i < n; i++) {
    const [dx, dy, w, ch] = cells[i], x = X + dx, y = top + dy;
    const img = await load(photos[i].blob);
    const k = Math.max(w / img.naturalWidth, ch / img.naturalHeight), sw = w / k, sh = ch / k;
    c.save(); c.beginPath(); c.roundRect(x, y, w, ch, 32); c.clip();
    c.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) / 2, sw, sh, x, y, w, ch);
    c.restore();
    const cap = photos[i].caption.trim();
    if (cap) {
      c.font = tc(36, 700);
      const label = fit(c, cap, w - 84), lw = c.measureText(label).width;
      box(c, x + 20, y + ch - 84, lw + 44, 64, 18, '#fff');
      text(c, label, x + 42, y + ch - 39, tc(36, 700), BLUE);
    }
  }
  return toBlob(cv, 'image/jpeg');
}

export async function drawWeek(s, w) {
  const P = WEEKLY, [cv, c] = await canvas(P.bg);
  const tw = text(c, '增重日記', 64, 96, tc(39, 700), P.soft, 'left', 6);
  c.font = tc(34, 700);
  const chip = `第 ${w.n} 週總結`, chipW = c.measureText(chip).width + 44;
  box(c, 64 + tw + 14, 54, chipW, 58, 29, P.main);
  text(c, chip, 64 + tw + 36, 95, tc(34, 700), P.ink);
  text(c, 'DAY ' + dayText(w.day), 64, 230, sg(136), P.ink, 'left', -3);
  text(c, `${md(w.from)}–${md(w.to)}`, W - 64, 226, sg(40), P.ink, 'right');
  box(c, X, 272, IW, 474, 32, P.card);
  weightBlock(c, s, w.avg, 272, '本週平均體重', { label: 76, labelPx: 42, num: 226, numPx: 144, chPx: 68, prog: 316, progPx: 39, barH: 44 }, P);
  box(c, X, 778, IW, 516, 32, P.card);
  const ix = X + 40;
  text(c, '本週打卡', ix, 852, tc(45, 700), P.ink);
  const cx = ix + 190, gapX = 12, cw = (IW - 80 - 190 - gapX * 6) / 7;
  const cell = (x, y, on) => {
    box(c, x, y, cw, 140, 20, on ? P.main : P.track);
    if (!on) return;
    const mx = x + cw / 2, my = y + 70;
    c.beginPath(); c.moveTo(mx - 20, my + 1); c.lineTo(mx - 6, my + 16); c.lineTo(mx + 21, my - 15);
    c.strokeStyle = '#fff'; c.lineWidth = 11; c.lineCap = c.lineJoin = 'round'; c.stroke();
  };
  for (let i = 0; i < 7; i++) {
    const x = cx + i * (cw + gapX);
    text(c, 'D' + (w.firstDay + i), x + cw / 2, 922, sg(33), P.soft, 'center');
    cell(x, 952, w.cells[i].kcal);
    cell(x, 1112, w.cells[i].workout);
  }
  text(c, '熱量攝取', ix, 1037, tc(42, 700), P.ink);
  text(c, '訓練', ix, 1197, tc(42, 700), P.ink);
  return toBlob(cv, 'image/png');
}
