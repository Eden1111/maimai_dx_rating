import { dxdataService, makeSheetKey } from '../../js/services/dxdataService.js';

const COVER_BASE_URL = 'https://shama.dxrating.net/images/cover/v2/';

const DIFF_SHORT_LABELS = Object.freeze({
  basic: 'BAS',
  advanced: 'ADV',
  expert: 'EXP',
  master: 'MAS',
  remaster: 'Re:M',
  utage: '宴',
});

const TYPE_SHORT_LABELS = Object.freeze({
  std: 'STD',
  dx: 'DX',
  utage: '宴',
});

/**
 * 依據 dxdata 的 imageName 組合曲繪圖片網址
 * @param {string} imageName
 * @returns {string}
 */
export function getJacketUrl(imageName) {
  const raw = String(imageName || '').trim();
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  const filename = /\.(jpg|jpeg|png|webp)$/i.test(raw) ? raw : `${raw}.jpg`;
  return `${COVER_BASE_URL}${encodeURIComponent(filename)}`;
}

/**
 * 從歌曲／譜面物件或目前曲庫資料集中反查 imageName
 */
export function resolveImageName(target = {}, dataset = dxdataService.getCachedDataset()) {
  if (!target) return '';
  if (typeof target.imageName === 'string' && target.imageName.trim()) {
    return target.imageName.trim();
  }
  if (!dataset) return '';

  if (target.songId && dataset.songById?.has(target.songId)) {
    const found = dataset.songById.get(target.songId);
    if (found?.imageName) return found.imageName;
  }
  if (target.title && dataset.songById?.has(target.title)) {
    const found = dataset.songById.get(target.title);
    if (found?.imageName) return found.imageName;
  }
  if (target.title && dataset.songByTitle?.has(target.title)) {
    const found = dataset.songByTitle.get(target.title);
    if (found?.imageName) return found.imageName;
  }
  if (target.songTitle && dataset.songByTitle?.has(target.songTitle)) {
    const found = dataset.songByTitle.get(target.songTitle);
    if (found?.imageName) return found.imageName;
  }
  if (target.key) {
    const sh =
      dataset.sheetByKey?.get(target.key) || dataset.sheetByTitleLookup?.get(target.key);
    if (sh?.imageName) return sh.imageName;
  }
  if ((target.songId || target.title) && target.type && target.difficulty) {
    const k = makeSheetKey(target.songId || target.title, target.type, target.difficulty);
    const sh = dataset.sheetByKey?.get(k) || dataset.sheetByTitleLookup?.get(k);
    if (sh?.imageName) return sh.imageName;
  }
  return '';
}

/**
 * 建立圓角正方形歌曲曲繪縮圖元素
 * @param {object} options
 * @param {string} [options.imageName]
 * @param {string} [options.title]
 * @param {'xs'|'sm'|'md'|'lg'} [options.size]
 */
export function createSongJacketEl({ imageName = '', title = '', size = 'md' } = {}) {
  const wrap = document.createElement('span');
  wrap.className = `wf-jacket wf-jacket-${size}`;
  wrap.setAttribute('aria-hidden', 'true');

  const url = getJacketUrl(imageName);
  if (!url) {
    wrap.classList.add('is-placeholder');
    wrap.textContent = '♪';
    return wrap;
  }

  const img = document.createElement('img');
  img.className = 'wf-jacket-img';
  img.src = url;
  img.alt = title ? `${title} 曲繪` : '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.referrerPolicy = 'no-referrer';
  img.addEventListener('error', () => {
    img.remove();
    wrap.classList.add('is-placeholder');
    wrap.textContent = '♪';
  });

  wrap.appendChild(img);
  return wrap;
}

/**
 * 建立參考圖風格的「難度｜定數」雙段膠囊＋「STD / DX」類型膠囊
 */
export function createChartPillGroup({
  type = '',
  difficulty = '',
  constant = null,
  level = '',
  isUtage = false,
  utagePrefix = '',
} = {}) {
  const group = document.createElement('span');
  group.className = 'wf-chart-pills';

  const typeKey = isUtage ? 'utage' : String(type || '').toLowerCase();
  const diffKey = isUtage ? 'utage' : String(difficulty || '').toLowerCase();

  // 左側：難度＋定數（或 Lv）雙段膠囊，例如 [ EXP | 13.0 ]
  const diffPill = document.createElement('span');
  diffPill.className = 'wf-diff-pill';
  diffPill.dataset.diff = diffKey;

  const diffMain = document.createElement('span');
  diffMain.className = 'wf-diff-pill-name';
  diffMain.textContent = isUtage
    ? utagePrefix
      ? `[${utagePrefix}]`
      : '宴'
    : DIFF_SHORT_LABELS[diffKey] || String(difficulty || '').toUpperCase();
  diffPill.appendChild(diffMain);

  const valueText =
    !isUtage && constant !== null && constant !== undefined && Number.isFinite(Number(constant))
      ? Number(constant).toFixed(1)
      : level
        ? `Lv.${level}`
        : '';

  if (valueText) {
    const diffVal = document.createElement('span');
    diffVal.className = 'wf-diff-pill-val';
    diffVal.textContent = valueText;
    diffPill.appendChild(diffVal);
  }

  group.appendChild(diffPill);

  // 右側：類型膠囊（STD / DX / 宴）
  if (typeKey) {
    const typePill = document.createElement('span');
    typePill.className = 'wf-type-pill';
    typePill.dataset.type = typeKey;
    typePill.textContent = TYPE_SHORT_LABELS[typeKey] || typeKey.toUpperCase();
    group.appendChild(typePill);
  }

  return group;
}
