// 富林組合屋：把地圖圖磚和外部程式庫存在這台電腦／手機裡，第二次打開地圖就不用再下載（網頁本身不快取，更新照樣馬上生效）
const TILE_CACHE = 'fulin-tiles-v1';
const LIB_CACHE = 'fulin-libs-v1';
const MAX_TILES = 6000; // 大約 100～150MB 以內，超過就把最舊的刪掉

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));

const isTile = u => u.hostname === 'server.arcgisonline.com' && u.pathname.includes('/tile/');
const isLib = u => (u.hostname === 'unpkg.com' && u.pathname.includes('leaflet@')) ||
  (u.hostname === 'cdnjs.cloudflare.com') || u.hostname === 'fonts.gstatic.com';

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  let u; try { u = new URL(e.request.url); } catch (x) { return; }
  if (isTile(u)) e.respondWith(cacheFirst(e.request, TILE_CACHE, true));
  else if (isLib(u)) e.respondWith(cacheFirst(e.request, LIB_CACHE, false));
});

let puts = 0;
async function cacheFirst(req, name, trimIt) {
  const c = await caches.open(name);
  const hit = await c.match(req, { ignoreVary: true });
  if (hit) return hit;
  try {
    const res = await fetch(req);
    if (res && (res.ok || (!trimIt && res.type === 'opaque'))) {
      c.put(req, res.clone()).catch(() => {});
      if (trimIt && ++puts % 200 === 0) trim(c);
    }
    return res;
  } catch (err) {
    return hit || Response.error();
  }
}
async function trim(c) {
  try { const keys = await c.keys(); const extra = keys.length - MAX_TILES; for (let i = 0; i < extra; i++) await c.delete(keys[i]); } catch (e) {}
}

// 背景先把台灣的地圖存起來（7～11 級，約 30MB 以內），之後拉近拉遠都很快
self.addEventListener('message', e => { if (e.data && e.data.type === 'warm') e.waitUntil(warm(e.data.base)); });
async function warm(base) {
  const c = await caches.open(TILE_CACHE);
  const lon2x = (lon, z) => Math.floor((lon + 180) / 360 * 2 ** z);
  const lat2y = (lat, z) => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z); };
  const urls = [];
  for (let z = 7; z <= 11; z++) {
    const x0 = lon2x(119.9, z), x1 = lon2x(122.1, z), y0 = lat2y(25.4, z), y1 = lat2y(21.8, z);
    for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) urls.push(base + z + '/' + y + '/' + x);
  }
  for (let i = 0; i < urls.length; i += 6) {
    await Promise.all(urls.slice(i, i + 6).map(async u => {
      const req = new Request(u, { mode: 'cors' });
      if (await c.match(req, { ignoreVary: true })) return;
      try { const res = await fetch(req); if (res && res.ok) await c.put(req, res); } catch (x) {}
    }));
  }
}
