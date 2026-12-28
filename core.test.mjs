import test from 'node:test';
import assert from 'node:assert/strict';
import * as K from './core.js';

const s = { ...K.DEFAULT_SETTINGS, startDate: '2030-01-10', startWeight: 60, goalWeight: 65, targets: { kcal: 2000, protein: 90, carb: 300, fat: 70 } };
const day = (date, o) => ({ ...K.emptyDay(date), ...o });

test('DAY 編號：開始日是 001，前一天是 000', () => {
  assert.equal(K.dayText(K.dayNumber(s, '2030-01-10')), '001');
  assert.equal(K.dayText(K.dayNumber(s, '2030-01-09')), '000');
  assert.equal(K.dayNumber(s, '2030-03-01'), 51);
});

const reply = `**今日合計：**
熱量約 1,750 大卡｜差 250 大卡❌
蛋白質 90 克｜剛好達標✅
碳水 180.5 克｜差 119.5 克❌
脂肪 80 克｜超出 10 克✅

| 品項 | 熱量 | 蛋白質 | 碳水 | 脂肪 |
|---|---|---|---|---|
| 玉米 1 根 | 130 | 4 | 27 | 1.5 |
| 白飯（新增） | 1,420 | 7.5 | 93 | 0.8 |`;
test('讀取 Claude 回覆（Markdown 與複製後的純文字）', () => {
  for (const t of [reply, reply.replace(/\*/g, '').replace(/^\|---.*\n/m, '').replace(/ \| /g, '\t').replace(/^\| | \|$/gm, '')]) {
    assert.deepEqual(K.parseClaude(t), { kcal: 1750, protein: 90, carb: 180.5, fat: 80, foods: ['玉米 1 根', '白飯'] });
  }
  assert.equal(K.parseClaude('哈囉').kcal, null);
});

test('文案', () => {
  const d = day('2030-01-11', { weight: 60.5, foods: '玉米\n- 牛肉麵', kcal: 1750, protein: 90, workout: [{ name: '伏地挺身', sets: '3', reps: '10', kg: '' }], diary: '不錯' });
  const days = new Map([['2030-01-10', day('2030-01-10', { weight: 60 })], [d.date, d]]);
  assert.equal(K.caption(s, days, d), `增重日記 DAY 002｜1/11
【體重】60.5 kg（+0.5） 完成度10%

【今天吃了】
・玉米
・牛肉麵

【攝取】
熱量 1,750 / 2,000 大卡｜差 250 ❌
蛋白質 90 / 90 g｜剛好達標 ✅

【訓練】伏地挺身 3 組 × 10 下 ✅
【小日記✏️】不錯

#增重日記 #增重 #居家重訓`);
});

test('文案：訓練沒填、休息日、多個動作', () => {
  const line = (o) => K.caption(s, new Map(), day('2030-01-11', o)).split('\n').find((l) => l.startsWith('【訓練】'));
  assert.equal(line({}), '【訓練】❌');
  assert.equal(line({ rest: true }), '【訓練】休息日');
  assert.equal(line({ workout: [{ name: '深蹲', sets: '3', reps: '12' }, { name: '啞鈴彎舉', sets: '3', reps: '10', kg: '5' }] }), '【訓練】深蹲 3 組 × 12 下、啞鈴彎舉 3 組 × 10 下（5 kg） ✅');
});

test('每週打卡與平均', () => {
  const days = new Map([day('2030-01-10', { weight: 60, kcal: 2000 }), day('2030-01-16', { weight: 61, kcal: 1999, workout: [{ name: 'a' }] }), day('2030-01-17', { weight: 90 })].map((d) => [d.date, d]));
  const w = K.week(s, days, 1, '2030-02-01');
  assert.equal(w.avg, 60.5); assert.equal(w.day, 7); assert.equal(w.to, '2030-01-16');
  assert.deepEqual(w.cells.map((c) => +c.kcal), [1, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(w.cells.map((c) => +c.workout), [0, 0, 0, 0, 0, 0, 1]);
});

test('匯入不覆蓋已填內容', () => {
  const m = K.mergeDay(day('2030-01-10', { weight: 60, rest: true }), { date: '2030-01-10', weight: 1, kcal: 5, workout: [{ name: 'x' }] });
  assert.equal(m.weight, 60); assert.equal(m.kcal, 5); assert.deepEqual(m.workout, []);
});

test('常用飲食：自訂優先，沒自訂時自動挑', () => {
  const days = new Map([day('2030-01-10', { foods: '蛋\n麵' }), day('2030-01-11', { foods: '蛋' })].map((d) => [d.date, d]));
  assert.deepEqual(K.commonFoods(s, days), ['蛋']);
  assert.deepEqual(K.commonFoods({ ...s, foods: ['飯'] }, days), ['飯']);
});

test('更正檔只取代指定欄位', () => {
  const m = K.mergeDay(day('2030-01-10', { weight: 60, kcal: 7, diary: '我' }), { date: '2030-01-10', weight: null, kcal: 5, diary: '他' }, ['weight']);
  assert.equal(m.weight, null); assert.equal(m.kcal, 7); assert.equal(m.diary, '我');
});

test('熱量達標與連續達標', () => {
  const days = new Map([['10', 2000], ['11', 2100], ['12', null], ['13', 2500]].map(([d, kcal]) => ['2030-01-' + d, day('2030-01-' + d, { kcal })]));
  assert.equal(K.streakPassed(s, days, '2030-01-10', '2030-01-11'), true);
  assert.equal(K.streakPassed(s, days, '2030-01-11', '2030-01-13'), false);
  assert.equal(K.kcalPassed({ ...s, kcalPassPercent: 90 }, { kcal: 1800 }), true);
  assert.equal(K.kcalPassed(s, { kcal: 1999 }), false);
});
