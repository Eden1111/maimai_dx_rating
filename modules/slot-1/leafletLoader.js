/**
 * 純前端按需載入 Leaflet.js (CDN) 載入器
 * - 僅於進入「機台地圖」分頁時載入，不影響其他頁面載入速度
 * - 內建雙 CDN 備援（unpkg → jsDelivr），離線時優雅降級不影響下方店鋪文字清單
 */

const LEAFLET_CDNS = [
  {
    css: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css',
    js: 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js',
  },
  {
    css: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css',
    js: 'https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js',
  },
];

let loadPromise = null;

function injectCss(href) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`link[data-leaflet-css="${href}"]`);
    if (existing) {
      resolve();
      return;
    }
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.leafletCss = href;
    link.onload = () => resolve();
    link.onerror = () => {
      link.remove();
      reject(new Error(`無法載入 Leaflet CSS: ${href}`));
    };
    document.head.appendChild(link);
  });
}

function injectScript(src) {
  return new Promise((resolve, reject) => {
    if (window.L && typeof window.L.map === 'function') {
      resolve(window.L);
      return;
    }
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.dataset.leafletJs = src;
    script.onload = () => {
      if (window.L && typeof window.L.map === 'function') {
        resolve(window.L);
      } else {
        reject(new Error('Leaflet 腳本已載入但未找到 window.L'));
      }
    };
    script.onerror = () => {
      script.remove();
      reject(new Error(`無法載入 Leaflet JS: ${src}`));
    };
    document.head.appendChild(script);
  });
}

export function loadLeaflet() {
  if (window.L && typeof window.L.map === 'function') {
    return Promise.resolve(window.L);
  }
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    let lastError = null;
    for (const cdn of LEAFLET_CDNS) {
      try {
        await injectCss(cdn.css);
        const L = await injectScript(cdn.js);
        return L;
      } catch (err) {
        lastError = err;
      }
    }
    loadPromise = null;
    throw lastError || new Error('無法載入 Leaflet 地圖函式庫');
  })();

  return loadPromise;
}
