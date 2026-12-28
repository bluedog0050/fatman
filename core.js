// 純計算，沒有畫面，方便測試。
export const NUTRIENTS = [
  { key: 'kcal', label: '熱量', unit: '大卡' },
  { key: 'protein', label: '蛋白質', unit: 'g' },
  { key: 'carb', label: '碳水', unit: 'g' },
  { key: 'fat', label: '脂肪', unit: 'g' },
];

export const DEFAULT_SETTINGS = {
  startDate: '', startWeight: null, goalWeight: null,
  targets: { kcal: null, protein: null, carb: null, fat: null },
  kcalPassPercent: 100,
  exercises: ['伏地挺身', '啞鈴彎舉', '啞鈴肩推', '啞鈴划船', '深蹲'],
  foods: null, // null 表示還沒自訂，改用紀錄裡重複出現的品項
  hashtags: '#增重日記 #增重 #居家重訓',
};

const pad = (n, w = 2) => String(n).padStart(w, '0');
export const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => toKey(new Date());
const utc = (key) => { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d); };
export const addDays = (key, n) => new Date(utc(key) + n * 864e5).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);
export const md = (key) => { const [, m, d] = key.split('-'); return `${+m}/${+d}`; };

// 開始日 = DAY 001，前一天 = DAY 000
export const dayNumber = (s, key) => (s.startDate ? diffDays(s.startDate, key) + 1 : 1);
export const dayText = (n) => (n < 0 ? '-' + pad(-n, 3) : pad(n, 3));

export const emptyDay = (date) => ({
  date, weight: null, foods: '', kcal: null, protein: null, carb: null, fat: null,
  workout: [], rest: false, diary: '', photos: [],
});

export function num(v) {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : null;
}
const round1 = (n) => Math.round(n * 10) / 10;
export const kg = (n) => (n == null ? '—' : n.toFixed(1));
export const fmt = (n) => (n == null ? '—' : round1(n).toLocaleString('en-US'));
export const signed = (n) => { const r = round1(n); return (r > 0 ? '+' : r < 0 ? '-' : '±') + Math.abs(r).toFixed(1); };

export const change = (s, w) => (w == null || s.startWeight == null ? null : round1(w - s.startWeight));
export function progress(s, w) {
  if (w == null || s.startWeight == null || s.goalWeight == null || s.goalWeight === s.startWeight) return null;
  const pct = Math.max(0, Math.min(1, (w - s.startWeight) / (s.goalWeight - s.startWeight)));
  return { pct, left: Math.max(0, round1(s.goalWeight - w)) };
}
export function averageWeight(days, from, to) {
  const ws = [];
  for (let k = from; k <= to; k = addDays(k, 1)) { const w = days.get(k)?.weight; if (w != null) ws.push(w); }
  return ws.length ? ws.reduce((a, b) => a + b, 0) / ws.length : null;
}
export const avg7 = (days, key) => averageWeight(days, addDays(key, -6), key);

// 當天熱量有沒有達到設定的打卡標準
export const kcalPassed = (s, d) =>
  d?.kcal != null && s.targets.kcal != null && d.kcal >= s.targets.kcal * s.kcalPassPercent / 100;

// a 到 b（含頭尾）每天都達標，曲線這一段才標紅
export function streakPassed(s, days, a, b) {
  for (let k = a; k <= b; k = addDays(k, 1)) if (!kcalPassed(s, days.get(k))) return false;
  return true;
}

// range: 7、30 或 'all'
export function weightSeries(days, key, range) {
  let from = range === 'all' ? null : addDays(key, -(range - 1));
  const pts = [...days.values()]
    .filter((d) => d.weight != null && d.date <= key && (!from || d.date >= from))
    .sort((a, b) => (a.date < b.date ? -1 : 1))
    .map((d) => ({ date: d.date, w: d.weight, avg: avg7(days, d.date) }));
  if (!from || (pts.length && pts[0].date > from)) from = pts[0]?.date ?? key;
  return { from, to: key, pts };
}

export function gap(value, target) {
  if (value == null || target == null) return null;
  const d = round1(value - target);
  return { ok: d >= 0, exact: d === 0, amount: Math.abs(d) };
}
const gapText = (g) => (g.exact ? '剛好達標' : `${g.ok ? '超出' : '差'} ${fmt(g.amount)}`);

export function workoutText(w) {
  let t = w.name;
  if (w.sets && w.reps) t += ` ${w.sets} 組 × ${w.reps} 下`;
  else if (w.sets) t += ` ${w.sets} 組`;
  else if (w.reps) t += ` ${w.reps} 下`;
  if (w.kg) t += `（${w.kg} kg）`;
  return t;
}
export const foodLines = (d) => d.foods.split('\n').map((l) => l.replace(/^[\s・•\-*]+|\s+$/g, '')).filter(Boolean);

// 常用飲食按鈕：有自訂就用自訂清單，否則取出現過兩天以上的品項
export function commonFoods(s, days, exceptDate) {
  if (s.foods?.length) return s.foods;
  const count = new Map();
  for (const d of days.values()) {
    if (d.date !== exceptDate) for (const f of new Set(foodLines(d))) count.set(f, (count.get(f) ?? 0) + 1);
  }
  return [...count].filter(([, n]) => n >= 2).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([f]) => f);
}

export function caption(s, days, d) {
  let head = `增重日記 DAY ${dayText(dayNumber(s, d.date))}｜${md(d.date)}`;
  if (d.weight != null) {
    const c = change(s, d.weight), p = progress(s, d.weight);
    head += `\n【體重】${fmt(d.weight)} kg${c != null ? `（${signed(c)}）` : ''}${p ? ` 完成度${Math.round(p.pct * 100)}%` : ''}`;
  }
  const out = [head];
  const foods = foodLines(d);
  if (foods.length) out.push('【今天吃了】\n' + foods.map((f) => '・' + f).join('\n'));
  const nut = NUTRIENTS.filter((n) => d[n.key] != null).map((n) => {
    const t = s.targets[n.key], g = gap(d[n.key], t);
    return `${n.label} ${fmt(d[n.key])}${g ? ` / ${fmt(t)}` : ''} ${n.unit}${g ? `｜${gapText(g)} ${g.ok ? '✅' : '❌'}` : ''}`;
  });
  if (nut.length) out.push('【攝取】\n' + nut.join('\n'));
  const train = d.workout.length ? d.workout.map(workoutText).join('、') + ' ✅' : d.rest ? '休息日' : '❌';
  out.push(`【訓練】${train}` + (d.diary.trim() ? `\n【小日記✏️】${d.diary.trim()}` : ''));
  if (s.hashtags.trim()) out.push(s.hashtags.trim());
  return out.join('\n\n');
}

// 讀 Claude 回覆的「今日合計」與品項表格
export function parseClaude(text) {
  let t = text.replace(/\*/g, '');
  const at = t.lastIndexOf('今日合計');
  if (at >= 0) t = t.slice(at);
  const pick = (name) => num(t.match(new RegExp(name + '[^\\d\\n|｜\\t]{0,5}([\\d,]+(?:\\.\\d+)?)'))?.[1]);
  const r = { kcal: pick('熱量'), protein: pick('蛋白質'), carb: pick('碳水'), fat: pick('脂肪'), foods: [] };
  for (const line of t.split('\n')) {
    const c = line.split(/\||\t/).map((x) => x.trim()).filter(Boolean);
    if (c.length === 5 && c.slice(1).every((x) => /^[\d,.]+$/.test(x))) r.foods.push(c[0].replace(/（(新增|已更新)）$/, ''));
  }
  return r;
}

export function week(s, days, n, now) {
  const from = addDays(s.startDate, (n - 1) * 7), to = addDays(from, 6);
  const end = to < now ? to : now;
  const cells = [...Array(7)].map((_, i) => {
    const d = days.get(addDays(from, i));
    return { kcal: kcalPassed(s, d), workout: !!d?.workout.length };
  });
  return { n, from, to, day: dayNumber(s, end), avg: averageWeight(days, from, to), firstDay: (n - 1) * 7 + 1, cells };
}
export function weekCaption(s, w) {
  const out = [`增重日記 第 ${w.n} 週總結｜${md(w.from)}–${md(w.to)}`];
  if (w.avg != null) {
    const c = change(s, w.avg), p = progress(s, w.avg);
    let t = `【本週平均體重】${kg(w.avg)} kg${c != null ? `（較起點 ${signed(c)}）` : ''}`;
    if (p) t += `\n【目標進度】${Math.round(p.pct * 100)}%｜還差 ${kg(p.left)} kg`;
    out.push(t);
  }
  out.push(`【本週打卡】\n熱量攝取 ${w.cells.filter((c) => c.kcal).length} / 7 天\n訓練 ${w.cells.filter((c) => c.workout).length} / 7 天`);
  if (s.hashtags.trim()) out.push(s.hashtags.trim());
  return out.join('\n\n');
}

// 匯入時只補空白欄位，不覆蓋已經填好的內容。
// 更正檔會用 overwrite 列出要直接取代的欄位（null 代表清空）。
export function mergeDay(cur, inc, overwrite = []) {
  const r = { ...emptyDay(inc.date), ...cur };
  for (const k of ['weight', 'foods', 'kcal', 'protein', 'carb', 'fat', 'diary']) {
    if (overwrite.includes(k) && k in inc) r[k] = inc[k];
    else if (r[k] == null || r[k] === '') r[k] = inc[k] ?? r[k];
  }
  if (!r.workout.length && !r.rest) { r.workout = inc.workout ?? []; r.rest = !!inc.rest; }
  if (!r.photos.length) r.photos = inc.photos ?? [];
  return r;
}
