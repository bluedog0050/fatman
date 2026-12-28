// 所有資料只存在這台手機的 IndexedDB，不會傳到任何伺服器。
let dbp;
function open() {
  dbp ??= new Promise((res, rej) => {
    const r = indexedDB.open('weight-diary', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('days', { keyPath: 'date' });
      r.result.createObjectStore('photos', { keyPath: 'id' });
      r.result.createObjectStore('kv');
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  return dbp;
}
async function run(store, mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => res(req.result);
    tx.onerror = tx.onabort = () => rej(tx.error);
  });
}
export const getAllDays = () => run('days', 'readonly', (s) => s.getAll());
export const putDay = (d) => run('days', 'readwrite', (s) => s.put(d));
export const getKV = (k) => run('kv', 'readonly', (s) => s.get(k));
export const putKV = (k, v) => run('kv', 'readwrite', (s) => s.put(v, k));
export const deletePhoto = (id) => run('photos', 'readwrite', (s) => s.delete(id));
// 照片以 ArrayBuffer 存放，避開 iOS 舊版 IndexedDB 存 Blob 的問題。
export async function putPhoto(id, blob) {
  const buf = await blob.arrayBuffer();
  return run('photos', 'readwrite', (s) => s.put({ id, buf }));
}
export async function getPhoto(id) {
  const r = await run('photos', 'readonly', (s) => s.get(id));
  return r ? new Blob([r.buf], { type: 'image/jpeg' }) : null;
}
