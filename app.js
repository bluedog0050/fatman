import * as db from './db.js';
import * as K from './core.js';
import { drawDaily, drawMeals, drawWeek } from './draw.js';

const $app = document.getElementById('app'), $tabs = document.getElementById('tabs'), $toast = document.getElementById('toast');
let settings, days = new Map(), tab = 'log', date = K.today(), lastToday = date, range = 7, weekNo = null, lastBackup = 0;
let job = 0; // 換頁時讓還在產圖的舊工作失效
let urls = [];

function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v;
    else el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((x) => x != null && x !== false));
  return el;
}
let toastTimer;
function toast(msg) {
  $toast.textContent = msg; $toast.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $toast.classList.remove('show'), 2600);
}
const fail = (e) => { console.error(e); toast('沒有成功：' + (e?.message || e)); };
const objectURL = (b) => { const u = URL.createObjectURL(b); urls.push(u); return u; };

const getDay = (key) => days.get(key) ?? K.emptyDay(key);
function saveDay(d) { days.set(d.date, d); return db.putDay(d).catch(fail); }
const saveSettings = () => db.putKV('settings', settings).catch(fail);

async function copy(text) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const t = h('textarea', { value: text, readOnly: true, className: 'file' });
    document.body.append(t); t.select();
    const ok = document.execCommand('copy'); t.remove();
    if (!ok) return toast('無法複製，請長按文字自行複製');
  }
  toast('已複製');
}
// 檔案要事先備好，iOS 才會允許在點擊當下打開分享選單
async function saveFiles(files) {
  if (navigator.canShare?.({ files })) {
    try { await navigator.share({ files }); } catch (e) { if (e.name !== 'AbortError') fail(e); else return false; }
    return true;
  }
  for (const f of files) {
    const u = URL.createObjectURL(f), a = h('a', { href: u, download: f.name });
    document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 60000);
  }
  return true;
}

function field(label, value, oninput, props = {}) {
  return h('label', {}, label, h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', value: value ?? '', oninput: (e) => oninput(e.target.value), ...props }));
}

function dateNav() {
  const go = (n) => { date = K.addDays(date, n); render(); };
  const isToday = date === K.today();
  return h('div', { className: 'row between' },
    h('button', { className: 'icon', ariaLabel: '前一天', onclick: () => go(-1) }, '‹'),
    h('div', { className: 'date' },
      h('div', { className: 'num day' }, 'DAY ' + K.dayText(K.dayNumber(settings, date))),
      h('div', { className: 'muted' }, K.md(date) + (isToday ? '（今天）' : '') + ' ▾'),
      h('input', { type: 'date', ariaLabel: '選擇日期', value: date, max: K.today(), onchange: (e) => { if (e.target.value) { date = e.target.value; render(); } } })),
    h('button', { className: 'icon', ariaLabel: '後一天', disabled: isToday, onclick: () => go(1) }, '›'));
}

/* ---------- 紀錄 ---------- */
function logPage() {
  const d = structuredClone(getDay(date));
  const save = () => saveDay(d);
  const out = [dateNav()];
  if (settings.startWeight == null || settings.goalWeight == null) {
    out.push(h('div', { className: 'card notice' }, h('b', {}, '第一次使用：請先到「設定」填起點、目標，或匯入檔案。'), h('button', { className: 'primary', onclick: () => go('settings') }, '前往設定')));
  } else if (days.size >= 7 && Date.now() - lastBackup > 7 * 864e5) {
    out.push(h('div', { className: 'card notice' }, h('b', {}, lastBackup ? '超過一週沒有備份了' : '還沒有備份過'), h('button', { onclick: () => go('settings') }, '去備份')));
  }

  const info = h('p', { className: 'muted' });
  const upd = () => {
    const c = K.change(settings, d.weight), p = K.progress(settings, d.weight), a = K.avg7(new Map(days).set(date, d), date);
    info.textContent = d.weight == null ? '早上空腹量完填這裡' : [c != null && `較起點 ${K.signed(c)} kg`, a != null && `7 日平均 ${K.kg(a)}`, p && `還差 ${K.kg(p.left)} kg`].filter(Boolean).join('｜');
  };
  upd();
  out.push(h('section', { className: 'card weight' }, h('h2', {}, '空腹體重（kg）'),
    h('input', { type: 'text', inputMode: 'decimal', autocomplete: 'off', ariaLabel: '空腹體重（公斤）', placeholder: '00.0', value: d.weight ?? '', oninput: (e) => {
      const v = K.num(e.target.value); d.weight = v != null && v >= 20 && v <= 300 ? v : null; save(); upd();
    } }), info));

  // 飲食
  const foods = h('textarea', { rows: 5, ariaLabel: '今天吃了什麼，一行一項', placeholder: '一行一項，例如：\n水煮玉米 1 根\n牛肉麵 1 碗', value: d.foods, oninput: (e) => { d.foods = e.target.value; save(); } });
  const freq = K.commonFoods(settings, days, date);
  const inputs = {};
  const nut = K.NUTRIENTS.map((n) => {
    const l = field(`${n.label}（${n.unit}）`, d[n.key], (v) => { d[n.key] = K.num(v); save(); });
    inputs[n.key] = l.querySelector('input');
    return l;
  });
  const apply = (text) => {
    const r = K.parseClaude(text), got = K.NUTRIENTS.filter((n) => r[n.key] != null);
    if (!got.length) return toast('找不到營養數字，請貼上含「今日合計」的回覆');
    for (const n of got) { d[n.key] = r[n.key]; inputs[n.key].value = r[n.key]; }
    if (!d.foods.trim() && r.foods.length) { d.foods = r.foods.join('\n'); foods.value = d.foods; }
    save(); paste.value = '';
    const miss = K.NUTRIENTS.filter((n) => r[n.key] == null).map((n) => n.label);
    toast(miss.length ? '已填入，但沒找到：' + miss.join('、') : '四個數字都填好了');
  };
  const paste = h('textarea', { rows: 2, ariaLabel: '貼上 Claude 的回覆', placeholder: '把 Claude 的回覆貼在這裡，數字會自動填好', oninput: (e) => { if (e.target.value.includes('脂肪')) apply(e.target.value); } });
  out.push(h('section', { className: 'card' }, h('h2', {}, '飲食'), foods,
    freq.length > 0 && h('div', { className: 'chips' }, freq.map((f) => h('button', { onclick: () => { d.foods = (d.foods.trimEnd() + '\n' + f).trimStart(); foods.value = d.foods; save(); } }, '＋ ' + f))),
    h('button', { onclick: () => (K.foodLines(d).length ? copy(`${K.md(date)} 今天吃了：\n${K.foodLines(d).map((f, i) => `${i + 1}. ${f}`).join('\n')}\n\n幫我估算今日合計（熱量、蛋白質、碳水、脂肪）`) : toast('先寫下今天吃了什麼')) }, '複製飲食，貼給 Claude 估算'),
    paste, h('div', { className: 'grid2' }, nut)));

  // 照片
  const list = h('div', { className: 'card', style: 'padding:0' });
  const drawPhotos = () => {
    list.hidden = !d.photos.length;
    list.replaceChildren(...d.photos.map((p, i) => {
      const img = h('img', { alt: p.caption || `餐點照片 ${i + 1}` });
      db.getPhoto(p.id).then((b) => { if (b) img.src = objectURL(b); }).catch(fail);
      const swap = (j) => { [d.photos[i], d.photos[j]] = [d.photos[j], d.photos[i]]; save(); drawPhotos(); };
      return h('div', { className: 'photo' }, img, h('div', { className: 'grow' },
        h('input', { type: 'text', ariaLabel: `照片 ${i + 1} 的餐點名稱`, placeholder: '餐點名稱（選填）', value: p.caption, oninput: (e) => { p.caption = e.target.value; save(); } }),
        h('div', { className: 'row' },
          h('button', { className: 'icon', ariaLabel: '往前移', disabled: i === 0, onclick: () => swap(i - 1) }, '↑'),
          h('button', { className: 'icon', ariaLabel: '往後移', disabled: i === d.photos.length - 1, onclick: () => swap(i + 1) }, '↓'),
          h('button', { className: 'bad', onclick: async () => { if (!confirm('刪除這張照片？')) return; d.photos.splice(i, 1); await save(); await db.deletePhoto(p.id).catch(fail); drawPhotos(); } }, '刪除'))));
    }));
  };
  drawPhotos();
  out.push(h('section', { className: 'card' }, h('h2', {}, '餐點照片'), list,
    h('label', { className: 'btn filebtn' }, '＋ 加照片', h('input', { type: 'file', className: 'file', accept: 'image/*', multiple: true, onchange: async (e) => {
      const files = [...e.target.files]; e.target.value = '';
      if (files.length) toast('照片處理中…');
      let bad = 0;
      for (const f of files) {
        try { const id = crypto.randomUUID(); await db.putPhoto(id, await shrink(f)); d.photos.push({ id, caption: '' }); await save(); }
        catch (err) { console.error(err); bad++; }
      }
      drawPhotos();
      if (files.length) toast(bad ? `${bad} 張照片加不進來` : `已加入 ${files.length} 張`);
    } })),
    h('p', { className: 'muted' }, '每 4 張排成一頁，超過會自動換下一頁。')));

  // 訓練
  const wl = h('div', { className: 'card', style: 'padding:0' });
  const restBtn = h('button', { onclick: () => { d.rest = !d.rest; if (d.rest) d.workout = []; save(); drawW(); } }, '休息日');
  const add = (name) => { d.rest = false; const last = lastSet(name); d.workout.push({ name, sets: last?.sets ?? '', reps: last?.reps ?? '', kg: last?.kg ?? '' }); save(); drawW(); };
  const drawW = () => {
    restBtn.className = d.rest ? 'on' : ''; restBtn.ariaPressed = String(d.rest);
    wl.hidden = !d.workout.length;
    wl.replaceChildren(...d.workout.map((w, i) => h('div', {}, h('b', {}, w.name), h('div', { className: 'set' },
      field('組數', w.sets, (v) => { w.sets = v; save(); }, { inputMode: 'numeric' }),
      field('每組次數', w.reps, (v) => { w.reps = v; save(); }, { inputMode: 'numeric' }),
      field('重量 kg', w.kg, (v) => { w.kg = v; save(); }),
      h('button', { className: 'icon bad', ariaLabel: `刪除${w.name}`, onclick: () => { d.workout.splice(i, 1); save(); drawW(); } }, '✕')))));
  };
  const lastSet = (name) => [...days.values()].filter((x) => x.date < date).sort((a, b) => (a.date < b.date ? 1 : -1)).flatMap((x) => x.workout).find((w) => w.name === name);
  drawW();
  const custom = h('input', { type: 'text', ariaLabel: '其他動作名稱', placeholder: '其他動作' });
  out.push(h('section', { className: 'card' }, h('h2', {}, '訓練'), wl,
    h('div', { className: 'chips' }, settings.exercises.map((n) => h('button', { onclick: () => add(n) }, '＋ ' + n)), restBtn),
    h('div', { className: 'row' }, h('div', { className: 'grow' }, custom), h('button', { onclick: () => {
      const n = custom.value.trim(); if (!n) return;
      custom.value = ''; add(n);
    } }, '加入')),
    h('p', { className: 'muted' }, '會自動帶入上次的組數、次數和重量。')));

  out.push(h('section', { className: 'card' }, h('h2', {}, '小日記'),
    h('textarea', { rows: 4, ariaLabel: '小日記', placeholder: '今天的一兩句話', value: d.diary, oninput: (e) => { d.diary = e.target.value; save(); } })),
    h('button', { className: 'primary', onclick: () => go('post') }, '產生貼文'));
  return out;
}

async function shrink(file) {
  const url = URL.createObjectURL(file), img = new Image();
  img.src = url;
  try {
    await img.decode();
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = h('canvas', { width: Math.round(img.naturalWidth * k), height: Math.round(img.naturalHeight * k) });
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('照片無法讀取'))), 'image/jpeg', 0.85));
  } finally { URL.revokeObjectURL(url); }
}

/* ---------- 貼文 ---------- */
function shots(names, make) {
  const one = names.length === 1, strip = h('div', { className: one ? '' : 'strip' }), files = [];
  const all = h('button', { className: 'primary', disabled: true, onclick: () => saveFiles(files) }, '圖片產生中…');
  const my = job;
  (async () => {
    for (let i = 0; i < names.length; i++) {
      const blob = await make(i);
      if (my !== job) return;
      const f = new File([blob], `${names[i]}.${blob.type === 'image/png' ? 'png' : 'jpg'}`, { type: blob.type });
      files.push(f);
      strip.append(h('div', {}, h('img', { className: 'shot', alt: names[i], src: objectURL(blob) }), !one && h('button', { onclick: () => saveFiles([f]) }, '下載這張')));
    }
    all.disabled = false; all.textContent = files.length > 1 ? `下載全部 ${files.length} 張` : '下載貼文圖';
  })().catch((e) => { all.textContent = '圖片產生失敗'; fail(e); });
  return [strip, all];
}

function postPage() {
  const d = getDay(date), text = K.caption(settings, days, d);
  const pages = Math.ceil(d.photos.length / 4), base = `day${K.dayText(K.dayNumber(settings, date))}`;
  const names = [`${base}-1`, ...Array.from({ length: pages }, (_, i) => `${base}-${i + 2}`)];
  return [dateNav(),
    h('section', { className: 'card' }, h('h2', {}, '貼文圖'),
      h('div', { className: 'row', role: 'group', ariaLabel: '體重曲線範圍' }, h('span', { className: 'muted' }, '曲線'),
        [[7, '7 天'], [30, '30 天'], ['all', '全部']].map(([v, l]) => h('button', { className: range === v ? 'on' : '', ariaPressed: String(range === v), onclick: () => { range = v; render(true); } }, l))),
      shots(names, async (i) => {
        if (i === 0) return drawDaily(settings, days, d, range);
        const ps = await Promise.all(d.photos.slice((i - 1) * 4, i * 4).map(async (p) => ({ caption: p.caption, blob: await db.getPhoto(p.id) })));
        return drawMeals(settings, date, ps.filter((p) => p.blob), i, pages);
      }),
      h('p', { className: 'muted' }, '在 iPhone 按下載後，選「儲存影像」就會存到照片。')),
    h('section', { className: 'card' }, h('h2', {}, '貼文文案'), h('div', { className: 'caption' }, text), h('button', { className: 'primary', onclick: () => copy(text) }, '複製文案'))];
}

/* ---------- 每週 ---------- */
function weekPage() {
  if (!settings.startDate) return [h('h1', {}, '每週總結'), h('p', {}, '請先到設定填開始日期。')];
  const now = K.today(), max = Math.max(1, Math.ceil(K.dayNumber(settings, now) / 7));
  weekNo = Math.min(max, Math.max(1, weekNo ?? max));
  const w = K.week(settings, days, weekNo, now), text = K.weekCaption(settings, w);
  return [h('div', { className: 'row between' },
      h('button', { className: 'icon', ariaLabel: '前一週', disabled: weekNo <= 1, onclick: () => { weekNo--; render(); } }, '‹'),
      h('div', { className: 'date' }, h('h1', {}, `第 ${weekNo} 週總結`), h('div', { className: 'muted' }, `${K.md(w.from)}–${K.md(w.to)}${now <= w.to ? '（進行中）' : ''}`)),
      h('button', { className: 'icon', ariaLabel: '後一週', disabled: weekNo >= max, onclick: () => { weekNo++; render(); } }, '›')),
    h('section', { className: 'card' }, h('h2', {}, '每週貼文圖'), shots([`week${weekNo}`], () => drawWeek(settings, w)),
      h('p', { className: 'muted' }, `熱量達到目標的 ${settings.kcalPassPercent}% 算打卡成功，可以在設定調整。`)),
    h('section', { className: 'card' }, h('h2', {}, '每週文案'), h('div', { className: 'caption' }, text), h('button', { className: 'primary', onclick: () => copy(text) }, '複製文案'))];
}

/* ---------- 設定 ---------- */
const toB64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result.split(',')[1]); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
const fromB64 = (s) => new Blob([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], { type: 'image/jpeg' });

async function makeBackup(withPhotos) {
  const photos = {};
  if (withPhotos) for (const d of days.values()) for (const p of d.photos) { const b = await db.getPhoto(p.id); if (b) photos[p.id] = await toB64(b); }
  const list = [...days.values()].map((d) => (withPhotos ? d : { ...d, photos: [] }));
  return new File([JSON.stringify({ app: 'weight-diary', version: 1, settings, days: list, photos })], `增重日記備份-${K.today()}.json`, { type: 'application/json' });
}
async function importFile(file) {
  let data;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('這不是備份檔'); }
  // weight-diary-fix 是更正檔，舊版 App 會拒絕它，避免只匯入一半
  const fix = data?.app === 'weight-diary-fix';
  if (!(fix || data?.app === 'weight-diary') || !Array.isArray(data.days)) throw new Error('這不是增重日記的備份檔');
  const ok = data.days.filter((d) => /^\d{4}-\d\d-\d\d$/.test(d?.date));
  for (const inc of ok) {
    const cur = days.get(inc.date), hadPhotos = cur?.photos.length;
    const m = K.mergeDay(cur, inc, fix ? data.overwrite : []);
    if (!hadPhotos) {
      m.photos = m.photos.filter((p) => data.photos?.[p.id]);
      for (const p of m.photos) await db.putPhoto(p.id, fromB64(data.photos[p.id]));
    }
    await saveDay(m);
  }
  if (data.settings && settings.startWeight == null) {
    settings = { ...K.DEFAULT_SETTINGS, ...data.settings, targets: { ...K.DEFAULT_SETTINGS.targets, ...data.settings.targets } };
    await saveSettings();
  } else if (fix && data.settings?.startDate) {
    settings.startDate = data.settings.startDate;
    await saveSettings();
  }
  // 剛匯入的內容本來就有檔案，一週後再提醒備份
  if (!lastBackup) { lastBackup = Date.now(); await db.putKV('lastBackup', lastBackup); }
  return ok.length;
}

function settingsPage() {
  const s = settings;
  let backup;
  const status = h('p', { className: 'muted' }, lastBackup ? `上次備份：${K.md(K.toKey(new Date(lastBackup)))}` : '還沒有備份過');
  const share = h('button', { className: 'primary', hidden: true, onclick: async () => { if (await saveFiles([backup])) { lastBackup = Date.now(); await db.putKV('lastBackup', lastBackup).catch(fail); status.textContent = '上次備份：今天'; } } }, '儲存備份檔');
  const prep = (label, photos) => h('button', { onclick: async (e) => {
    const b = e.currentTarget; b.disabled = true;
    try { backup = await makeBackup(photos); share.hidden = false; toast('備份檔準備好了，按「儲存備份檔」'); } catch (err) { fail(err); } finally { b.disabled = false; }
  } }, label);
  return [h('h1', {}, '設定'),
    h('section', { className: 'card' }, h('h2', {}, '目標'),
      h('label', {}, 'DAY 001 是哪一天', h('input', { type: 'date', value: s.startDate, onchange: (e) => { if (e.target.value) { s.startDate = e.target.value; saveSettings(); } } })),
      h('div', { className: 'grid2' },
        field('起點體重 kg', s.startWeight, (v) => { s.startWeight = K.num(v); saveSettings(); }),
        field('目標體重 kg', s.goalWeight, (v) => { s.goalWeight = K.num(v); saveSettings(); }),
        K.NUTRIENTS.map((n) => field(`每日${n.label}（${n.unit}）`, s.targets[n.key], (v) => { s.targets[n.key] = K.num(v); saveSettings(); }))),
      field('熱量達到目標的幾 % 算打卡成功', s.kcalPassPercent, (v) => { s.kcalPassPercent = K.num(v) ?? 100; saveSettings(); })),
    h('section', { className: 'card' }, h('h2', {}, '常用內容'),
      h('label', {}, '常用飲食（一行一個）', h('textarea', { rows: 6, placeholder: '例如：\n水煮蛋 1 顆\n高蛋白粉 1 匙', value: K.commonFoods(s, days).join('\n'), oninput: (e) => { const l = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean); s.foods = l.length ? l : null; saveSettings(); } })),
      h('p', { className: 'muted' }, '清單會變成「紀錄」頁的飲食按鈕。改過之後就固定用你的清單；全部清空則恢復自動挑選常吃的品項。'),
      h('label', {}, '常用訓練動作（一行一個）', h('textarea', { rows: 5, value: s.exercises.join('\n'), oninput: (e) => { s.exercises = e.target.value.split('\n').map((x) => x.trim()).filter(Boolean); saveSettings(); } })),
      h('label', {}, '貼文標籤', h('textarea', { rows: 2, value: s.hashtags, oninput: (e) => { s.hashtags = e.target.value; saveSettings(); } }))),
    h('section', { className: 'card' }, h('h2', {}, '備份與匯入'), status,
      h('div', { className: 'row wrap' }, prep('備份（含照片）', true), prep('只備份文字', false)), share,
      h('label', { className: 'btn filebtn' }, '匯入檔案', h('input', { type: 'file', className: 'file', accept: '.json,application/json', onchange: async (e) => {
        const f = e.target.files[0]; e.target.value = ''; if (!f) return;
        try { const n = await importFile(f); render(); toast(`已匯入 ${n} 天`); } catch (err) { fail(err); }
      } })),
      h('p', { className: 'muted' }, '資料只存在這台手機。刪除 App 或換手機前，請先備份到「檔案」。匯入只會補空白的欄位，不會蓋掉你填過的內容。'))];
}

/* ---------- 外框 ---------- */
const PAGES = { log: ['紀錄', logPage], post: ['貼文', postPage], week: ['每週', weekPage], settings: ['設定', settingsPage] };
function go(t) { tab = t; render(); }
function render(keepScroll) {
  job++;
  urls.forEach((u) => URL.revokeObjectURL(u)); urls = [];
  $app.replaceChildren(...PAGES[tab][1]().flat(Infinity).filter(Boolean));
  $tabs.replaceChildren(...Object.entries(PAGES).map(([k, [l]]) => h('button', { onclick: () => go(k), ...(k === tab ? { 'aria-current': 'page' } : {}) }, l)));
  if (keepScroll !== true) scrollTo(0, 0);
}
// 換日期會重畫按鈕，第二下可能落在新元素上，再擋一次連點放大（輸入框保留連點選字）
document.addEventListener('dblclick', (e) => { if (!e.target.closest('input, textarea')) e.preventDefault(); });
document.addEventListener('visibilitychange', () => {
  const t = K.today();
  if (!document.hidden && t !== lastToday) { if (date === lastToday) { date = t; weekNo = null; render(); } lastToday = t; }
});

(async () => {
  const [list, s, b] = await Promise.all([db.getAllDays(), db.getKV('settings'), db.getKV('lastBackup')]);
  days = new Map(list.map((d) => [d.date, d]));
  settings = { ...structuredClone(K.DEFAULT_SETTINGS), startDate: K.today(), ...s };
  lastBackup = b ?? 0;
  render();
  navigator.storage?.persist?.().catch(() => {});
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(console.error);
})().catch((e) => { $app.textContent = '打不開手機上的資料：' + (e?.message || e); });
