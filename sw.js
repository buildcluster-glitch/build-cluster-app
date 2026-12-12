// Service Worker: アプリシェル(index.html + アイコン)をキャッシュ
// オフラインでも localStorage データで動く + 起動が早い
// 更新時はバージョンを上げる → ユーザー次回起動時にキャッシュ更新

// ⚠版を上げるたびにここも上げる。据え置きだと古い実体が居座り続ける(v1.30.406のまま固定されていた)
const CACHE = 'build-cluster-app-v1.30.982';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon.svg',
  './kurasuke.png',
  // 🩹 v1.30.981(鈴木 iPhone 4Gで「読み込みが終わっていません」12/12): index.html が起動途中で同期読込みする projection.js。
  //   ここに無いと、版を上げるたびに古いキャッシュごと消え、次の起動で電波待ち=画面が出ない。?v= は index.html の読込みと完全一致させる
  './projection.js?v=1.30.824',
];

self.addEventListener('install', e=>{
  e.waitUntil(
    caches.open(CACHE).then(c=>c.addAll(ASSETS)).then(()=>self.skipWaiting())
  );
});

self.addEventListener('activate', e=>{
  e.waitUntil(
    caches.keys().then(names => Promise.all(
      names.filter(n => n !== CACHE).map(n => caches.delete(n))
    )).then(()=>self.clients.claim())
  );
});

self.addEventListener('fetch', e=>{
  const url = new URL(e.request.url);
  // GAS API は常にネットワーク (キャッシュしない)
  if(url.hostname === 'script.google.com'){
    return;
  }
  // 同一オリジンのみキャッシュ戦略
  if(url.origin !== location.origin) return;
  // 🚦 flags.json(非常用スイッチ・v1.30.705)は常にネットワーク。キャッシュに残すと切替が効かない
  if(url.pathname.endsWith('/flags.json')) return;
  // network-first for HTML (常に最新を試す)
  // cache:'no-cache' = HTTPキャッシュ(GitHub Pagesのmax-age=600)を経由せず毎回サーバーに確認
  // (変更なければ304で軽い。これが無いと配信後最大10分間 古いHTMLが返り続ける)
  if(e.request.mode === 'navigate' || e.request.destination === 'document'){
    // 🩹 v1.30.981: 電波が弱いと最新の取得が終わらず真っ白で待ち続けた(鈴木 iPhone 4G 12/12)。
    //   4秒で返事が来なければ、キャッシュにある前の画面で先に開く。取得は裏で続け、次回の起動で新しい版になる。
    const net = fetch(e.request, {cache:'no-cache'}).then(res => {
      if(res && res.ok && res.type === 'basic'){
        const clone = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone)).catch(()=>{});
      }
      return res;
    });
    e.waitUntil(net.catch(()=>{}));
    e.respondWith(new Promise(resolve => {
      let done = false;
      const give = r => { if(!done && r){ done = true; resolve(r); } };
      const fromCache = () => caches.match(e.request).then(r => r || caches.match('./index.html'));
      const timer = setTimeout(() => { fromCache().then(r => give(r)); }, 4000);
      net.then(res => {
        if(res && res.ok){ clearTimeout(timer); give(res); return; }
        fromCache().then(r => { clearTimeout(timer); give(r || res); });
      }).catch(() => {
        fromCache().then(r => { clearTimeout(timer); give(r || Response.error()); });
      });
    }));
    return;
  }
  // cache-first for others (icon, manifest)
  e.respondWith(
    caches.match(e.request).then(r => r || fetch(e.request).then(res=>{
      if(res && res.ok && res.type === 'basic'){          // ⚠ここも成功した時だけ
        const clone = res.clone();
        caches.open(CACHE).then(c => c.put(e.request, clone)).catch(()=>{});
      }
      return res;
    }))
  );
});
