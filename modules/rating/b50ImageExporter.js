/**
 * B50 圖片匯出引擎（純前端 HTML5 Canvas 2D，零外部相依）
 *
 * - 外部版面（背景、頁首總覽、分區標題、五欄網格、頁尾）維持原有設定不動
 * - 單張曲目格子內支援：
 *   1. 歌曲曲繪封面背景（CORS 安全預載，避免 Canvas 汙染）＋可讀性深色漸層遮罩
 *   2. 難度專屬色彩頂條與右上角 DX / STD 標籤
 *   3. 向量繪製之 FC / FC+ / AP / AP+、FS / FS+ / FDX / FDX+ 圓形圖示徽章
 *   4. 向量繪製之 DX 星數（✦1～✦5）菱星圖示徽章
 *   5. 保留遊玩次數、達成率、評價階級、定數與大字 Rating
 * - 完整保留 registerB50ImageTheme() 主題擴充與繪圖 Hook 介面
 */

import { getJacketUrl, resolveImageName } from '../_shared/songJacket.js';

const CLOUDFRONT_COVER_BASE_URL = 'https://dp4p6x0xfi5o9.cloudfront.net/maimai/img/cover/';

const OFFICIAL_ICON_FILES = Object.freeze({
  'fc:fc': 'fc.png',
  'fc:fc+': 'fcp.png',
  'fc:ap': 'ap.png',
  'fc:ap+': 'app.png',
  'fs:fs': 'fs.png',
  'fs:fs+': 'fsp.png',
  'fs:fdx': 'fdx.png',
  'fs:fdx+': 'fdxp.png',
  'star:1': 'dxstar_1.png',
  'star:2': 'dxstar_2.png',
  'star:3': 'dxstar_3.png',
  'star:4': 'dxstar_4.png',
  'star:5': 'dxstar_5.png',
  'rank:SSS+': 'rank_sssp.png',
  'rank:SSS': 'rank_sss.png',
  'rank:SS+': 'rank_ssp.png',
  'rank:SS': 'rank_ss.png',
  'rank:S+': 'rank_sp.png',
  'rank:S': 'rank_s.png',
  'rank:AAA': 'rank_aaa.png',
  'rank:AA': 'rank_aa.png',
  'rank:A': 'rank_a.png',
  'rank:BBB': 'rank_bbb.png',
  'rank:BB': 'rank_bb.png',
  'rank:B': 'rank_b.png',
  'rank:C': 'rank_c.png',
  'rank:D': 'rank_d.png',
});

/** @type {Map<string, HTMLImageElement | null>} */
const _officialIconCache = new Map();
let _officialIconsPromise = null;

/** @type {Map<string, HTMLImageElement | null>} */
const _themeAssetCache = new Map();
/** @type {Map<string, Promise<Map<string, HTMLImageElement | null>>>} */
const _themeAssetPromises = new Map();

const THEME_ASSET_FILES = Object.freeze({
  circle: Object.freeze({
    pattern: '../../assets/themes/circle/bg_pattern.png',
    tl: '../../assets/themes/circle/top_left.png',
    tr: '../../assets/themes/circle/top_right_pc.png',
    bl: '../../assets/themes/circle/bottom_left_pc.png',
    br: '../../assets/themes/circle/bottom_right.png',
    hdrLeft: '../../assets/themes/circle/icon_header_left.png',
    hdrRight: '../../assets/themes/circle/icon_header_right.png',
    logo: '../../assets/themes/circle/logo.png',
  }),
  magical: Object.freeze({
    scenery: '../../assets/themes/magical/sp_bg_02.png',
    cloud: '../../assets/themes/magical/cloud_01.png',
    note1: '../../assets/themes/magical/note_01.png',
    note2: '../../assets/themes/magical/note_02.png',
    front: '../../assets/themes/magical/front.png',
    titleBase: '../../assets/themes/magical/title_base.png',
    logo: '../../assets/themes/magical/logo.png',
  }),
});

function resolveRelativeAssetUrl(relPath) {
  try {
    return new URL(relPath, import.meta.url).href;
  } catch {
    return relPath.replace(/^\.\.\/\.\.\//, './');
  }
}

/**
 * 預載指定世代主題的本地同源圖片素材（無 CORS Canvas 汙染問題）
 */
export function preloadB50ThemeImages(themeId) {
  const key = String(themeId || '').toLowerCase();
  const manifest = THEME_ASSET_FILES[key];
  if (!manifest) return Promise.resolve(_themeAssetCache);
  if (_themeAssetPromises.has(key)) return _themeAssetPromises.get(key);

  const p = Promise.all(
    Object.entries(manifest).map(async ([slot, relPath]) => {
      const cacheKey = `${key}:${slot}`;
      if (_themeAssetCache.has(cacheKey)) return;
      const img = await loadLocalIconImage(resolveRelativeAssetUrl(relPath), 5000);
      _themeAssetCache.set(cacheKey, img);
    })
  ).then(() => _themeAssetCache);

  _themeAssetPromises.set(key, p);
  return p;
}

function getThemeAsset(themeId, slot) {
  return _themeAssetCache.get(`${themeId}:${slot}`) || null;
}

/**
 * 將網站目前啟用的世代主題（data-theme）對應至 B50 圖片主題 ID
 */
export function resolveB50ThemeForSiteTheme(siteThemeId) {
  const norm = String(siteThemeId || '').trim().toLowerCase();
  if (norm === 'circle' || norm === 'magical' || norm === 'prism') return norm;
  if (norm === 'wireframe') return 'wireframe-basic';
  return 'circle';
}

function resolveOfficialIconUrl(filename) {
  try {
    return new URL(`../../assets/icons/${filename}`, import.meta.url).href;
  } catch {
    return `./assets/icons/${filename}`;
  }
}

function loadLocalIconImage(url, timeoutMs = 4000) {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);
    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(img.naturalWidth > 0 ? img : null);
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * 預載本地官方 maimai DX NET 圖示素材（FC/AP、FS/FDX、DX 星數 1~5、評價 SSS+~D）
 * 全數由本站同源 assets/icons/ 載入，無 CORS Canvas 汙染問題。
 */
export function preloadB50OfficialIcons() {
  if (_officialIconsPromise) return _officialIconsPromise;
  const entries = Object.entries(OFFICIAL_ICON_FILES);
  _officialIconsPromise = Promise.all(
    entries.map(async ([key, filename]) => {
      if (_officialIconCache.has(key)) return;
      const img = await loadLocalIconImage(resolveOfficialIconUrl(filename));
      _officialIconCache.set(key, img);
    })
  ).then(() => _officialIconCache);
  return _officialIconsPromise;
}

function getOfficialIcon(key, customIconMap = null) {
  if (customIconMap instanceof Map && customIconMap.has(key)) {
    return customIconMap.get(key);
  }
  return _officialIconCache.get(key) || null;
}

function drawSpriteContainHeight(ctx, img, leftX, centerY, targetH) {
  const iw = img?.naturalWidth || img?.width || 0;
  const ih = img?.naturalHeight || img?.height || 0;
  if (!iw || !ih) return 0;
  const drawW = targetH * (iw / ih);
  const topY = centerY - targetH / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetX = 0;
  ctx.shadowOffsetY = 1;
  ctx.drawImage(img, leftX, topY, drawW, targetH);
  ctx.restore();
  return drawW;
}

const DIFF_STYLES = Object.freeze({
  basic: Object.freeze({ bg: '#22bb5b', dark: '#144927', text: '#ffffff', border: '#26c963' }),
  advanced: Object.freeze({ bg: '#fb9c2d', dark: '#6b3d06', text: '#ffffff', border: '#ffaa3b' }),
  expert: Object.freeze({ bg: '#f64861', dark: '#661522', text: '#ffffff', border: '#ff5c73' }),
  master: Object.freeze({ bg: '#9e45e2', dark: '#3e1563', text: '#ffffff', border: '#b15cf0' }),
  remaster: Object.freeze({ bg: '#e9cfff', dark: '#4d2273', text: '#571e8c', border: '#c994ff' }),
});

/** @type {Map<string, HTMLImageElement | null>} */
const _coverCache = new Map();

/**
 * 預設主題（外框維持原版極簡線框，格子內使用曲繪封面＋圖示徽章）
 */
export const DEFAULT_WIREFRAME_THEME = Object.freeze({
  id: 'wireframe-basic',
  name: '極簡白底（原版）',
  description: '外框維持原版極簡線框，格子內顯示曲繪封面、DX 星數與 FC/AP/FS 圖示徽章。',
  palette: Object.freeze({
    canvasBg: '#ffffff',
    panelBg: '#f7f7f7',
    cardBg: '#1b1f2e',
    emptyCardBg: '#fafafa',
    border: '#bdbdbd',
    borderStrong: '#222222',
    textPrimary: '#1a1a1a',
    textSecondary: '#555555',
    badgeBg: '#efefef',
    badgeText: '#1a1a1a',
    difficultyAccent: Object.freeze({
      basic: '#22bb5b',
      advanced: '#fb9c2d',
      expert: '#f64861',
      master: '#9e45e2',
      remaster: '#c994ff',
    }),
  }),
  typography: Object.freeze({
    fontFamily: '"Noto Sans TC", "Microsoft JhengHei", system-ui, -apple-system, sans-serif',
    monoFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  }),
  layout: Object.freeze({
    scale: 2, // 2x 高解析度輸出，確保文字與徽章銳利
    padding: 36,
    columns: 5,
    cardWidth: 256,
    cardHeight: 122,
    gapX: 14,
    gapY: 14,
    headerHeight: 152,
    sectionTitleHeight: 42,
    sectionGap: 28,
    footerHeight: 46,
    borderRadius: 0, // 外框維持直角，卡片內部採用圓角裁切
  }),
  hooks: Object.freeze({
    drawBackground: null,
    drawHeader: null,
    drawSectionTitle: null,
    drawCard: null,
    drawFooter: null,
  }),
});

/* =========================================================
 * 多世代 B50 匯出背景／標題／頁尾繪製函式（CiRCLE / MAGiCAL / PRiSM）
 * ========================================================= */

function drawCircleB50Background(ctx, width, height) {
  // 1. 外框虹彩漸層（比照 maimai.sega.com .bg.circle）
  const outerGrad = ctx.createLinearGradient(0, 0, 0, height);
  outerGrad.addColorStop(0, '#55e5fd');
  outerGrad.addColorStop(0.12, '#bf9cff');
  outerGrad.addColorStop(0.24, '#ff97ef');
  outerGrad.addColorStop(0.38, '#fc9ccc');
  outerGrad.addColorStop(0.5, '#ffbcd7');
  outerGrad.addColorStop(0.62, '#fc9ccc');
  outerGrad.addColorStop(0.75, '#ff97ef');
  outerGrad.addColorStop(0.88, '#bf9cff');
  outerGrad.addColorStop(1, '#55e5fd');
  ctx.fillStyle = outerGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. 內縮圓角粉紫藍星軌畫布
  const inset = 14;
  const innerW = width - inset * 2;
  const innerH = height - inset * 2;
  ctx.save();
  drawRoundedRectPath(ctx, inset, inset, innerW, innerH, 28);
  ctx.clip();

  const innerGrad = ctx.createRadialGradient(
    width * 0.5,
    height * 0.36,
    60,
    width * 0.5,
    height * 0.45,
    Math.max(width, height) * 0.72
  );
  innerGrad.addColorStop(0, '#ffbcd7');
  innerGrad.addColorStop(0.32, '#fc9ccc');
  innerGrad.addColorStop(0.55, '#ff97ef');
  innerGrad.addColorStop(0.78, '#bf9cff');
  innerGrad.addColorStop(1, '#55e5fd');
  ctx.fillStyle = innerGrad;
  ctx.fillRect(inset, inset, innerW, innerH);

  // 官方同心圓透視網格圖騰（上下各疊一層覆蓋長畫布）
  const patternImg = getThemeAsset('circle', 'pattern');
  if (patternImg && patternImg.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.34;
    const pSize = Math.max(width * 1.15, 1300);
    ctx.drawImage(patternImg, (width - pSize) / 2, -pSize * 0.16, pSize, pSize);
    ctx.drawImage(patternImg, (width - pSize) / 2, height - pSize * 0.84, pSize, pSize);
    ctx.restore();
  }

  // 官方 CiRCLE 四角絲帶
  const tl = getThemeAsset('circle', 'tl');
  if (tl && tl.naturalWidth > 0) {
    const w = 420;
    const h = w * (tl.naturalHeight / tl.naturalWidth);
    ctx.drawImage(tl, inset, inset, w, h);
  }
  const tr = getThemeAsset('circle', 'tr');
  if (tr && tr.naturalWidth > 0) {
    const w = 230;
    const h = w * (tr.naturalHeight / tr.naturalWidth);
    ctx.drawImage(tr, width - inset - w, inset, w, h);
  }
  const bl = getThemeAsset('circle', 'bl');
  if (bl && bl.naturalWidth > 0) {
    const w = 135;
    const h = w * (bl.naturalHeight / bl.naturalWidth);
    ctx.drawImage(bl, inset, height - inset - h, w, h);
  }
  const br = getThemeAsset('circle', 'br');
  if (br && br.naturalWidth > 0) {
    const w = 340;
    const h = w * (br.naturalHeight / br.naturalWidth);
    ctx.drawImage(br, width - inset - w, height - inset - h, w, h);
  }

  ctx.restore();

  // 內框細白光邊
  ctx.save();
  drawRoundedRectPath(ctx, inset + 0.5, inset + 0.5, innerW - 1, innerH - 1, 28);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.stroke();
  ctx.restore();
}

function drawCircleSectionTitle(ctx, x, y, title, theme) {
  const { typography } = theme;
  ctx.save();
  ctx.font = `800 19px ${typography.fontFamily}`;
  const textW = ctx.measureText(title).width;
  const leftIcon = getThemeAsset('circle', 'hdrLeft');
  const rightIcon = getThemeAsset('circle', 'hdrRight');
  const iconW = leftIcon ? 20 : 0;
  const iconH = 23;
  const padX = 18;
  const pillH = 34;
  const pillW = padX * 2 + textW + (iconW ? (iconW + 8) * 2 : 0);
  const pillY = y + 3;

  // 硬陰影白膠囊
  drawRoundedRectPath(ctx, x + 5, pillY + 5, pillW, pillH, 17);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
  ctx.fill();

  drawRoundedRectPath(ctx, x, pillY, pillW, pillH, 17);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fill();

  let curX = x + padX;
  const centerY = pillY + pillH / 2;
  if (leftIcon && leftIcon.naturalWidth > 0) {
    ctx.drawImage(leftIcon, curX, centerY - iconH / 2, iconW, iconH);
    curX += iconW + 8;
  }

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#0b3871';
  ctx.fillText(title, curX, centerY + 0.5);
  curX += textW + 8;

  if (rightIcon && rightIcon.naturalWidth > 0) {
    ctx.drawImage(rightIcon, curX, centerY - iconH / 2, iconW, iconH);
  }
  ctx.restore();
}

function drawCircleFooter(ctx, rect, b50, options, theme) {
  const { x, y, w } = rect;
  const { typography } = theme;
  const h = 42;

  ctx.save();
  drawRoundedRectPath(ctx, x + 5, y + 5, w, h, 21);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
  ctx.fill();

  drawRoundedRectPath(ctx, x, y, w, h, 21);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fill();

  // 頂部桃紅置中飾條
  const capW = Math.min(340, w * 0.45);
  drawRoundedRectPath(ctx, x + (w - capW) / 2, y, capW, 4, 2);
  ctx.fillStyle = '#f93eac';
  ctx.fill();

  let leftTextX = x + 20;
  const logo = getThemeAsset('circle', 'logo');
  if (logo && logo.naturalWidth > 0) {
    const lh = 22;
    const lw = lh * (logo.naturalWidth / logo.naturalHeight);
    ctx.drawImage(logo, leftTextX, y + (h - lh) / 2, lw, lh);
    leftTextX += lw + 12;
  }

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#0b3871';
  ctx.font = `700 13px ${typography.fontFamily}`;
  ctx.textAlign = 'left';
  ctx.fillText(options.siteTitle || 'maimai DX B50', leftTextX, y + h / 2 + 1);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#4a6388';
  ctx.font = `600 12.5px ${typography.fontFamily}`;
  ctx.fillText(`CiRCLE Style · 產生時間：${formatExportTime(options.exportedAt)}`, x + w - 20, y + h / 2 + 1);
  ctx.restore();
}

function drawMagicalB50Background(ctx, width, height) {
  // 1. 碧藍魔法王國天空漸層
  const skyGrad = ctx.createLinearGradient(0, 0, 0, height);
  skyGrad.addColorStop(0, '#2ba2e6');
  skyGrad.addColorStop(0.32, '#5cc9f8');
  skyGrad.addColorStop(0.66, '#9aefff');
  skyGrad.addColorStop(1, '#3ec7d8');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, width, height);

  // 2. 上方飄浮雲朵與魔法音符
  const cloud = getThemeAsset('magical', 'cloud');
  if (cloud && cloud.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.68;
    ctx.drawImage(cloud, -40, -30, 420, 420);
    ctx.drawImage(cloud, width - 380, 40, 380, 380);
    ctx.restore();
  }
  const note1 = getThemeAsset('magical', 'note1');
  if (note1 && note1.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.85;
    ctx.drawImage(note1, width - 190, 26, 150, 75);
    ctx.restore();
  }
  const note2 = getThemeAsset('magical', 'note2');
  if (note2 && note2.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.8;
    ctx.drawImage(note2, 18, 200, 88, 115);
    ctx.restore();
  }

  // 3. 官方魔法城堡／彩虹／水藍湖景（sp_bg_02.png 鋪於中下方）
  const scenery = getThemeAsset('magical', 'scenery');
  if (scenery && scenery.naturalWidth > 0) {
    const drawW = width;
    const drawH = Math.max(width * (scenery.naturalHeight / scenery.naturalWidth), height * 0.56);
    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.drawImage(scenery, 0, height - drawH, drawW, drawH);
    ctx.restore();
  }

  // 4. 底部官方草地石板前景條
  const front = getThemeAsset('magical', 'front');
  if (front && front.naturalWidth > 0) {
    const fh = 64;
    const fw = fh * (front.naturalWidth / front.naturalHeight);
    ctx.save();
    ctx.globalAlpha = 0.94;
    for (let fx = 0; fx < width; fx += fw) {
      ctx.drawImage(front, fx, height - fh, fw, fh);
    }
    ctx.restore();
  }

  // 5. 右側官方綠藍垂直飾條
  const stripeW = 10;
  const segH = 120;
  const colors = ['#1e7342', '#145ea8', '#41b48f'];
  for (let sy = 0, idx = 0; sy < height; sy += segH, idx++) {
    ctx.fillStyle = colors[idx % colors.length];
    ctx.fillRect(width - stripeW, sy, stripeW, segH);
  }
}

function drawMagicalSectionTitle(ctx, x, y, title, theme) {
  const { typography } = theme;
  ctx.save();
  ctx.font = `800 18.5px ${typography.fontFamily}`;
  const textW = ctx.measureText(title).width;
  const titleBase = getThemeAsset('magical', 'titleBase');
  const boxW = Math.max(textW + 96, 360);
  const boxH = 38;
  const boxY = y + 1;

  if (titleBase && titleBase.naturalWidth > 0) {
    ctx.drawImage(titleBase, x, boxY, boxW, boxH);
  } else {
    drawRoundedRectPath(ctx, x, boxY, boxW, boxH, 19);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#41b48f';
    ctx.stroke();
  }

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#17466d';
  ctx.fillText(title, x + boxW / 2, boxY + boxH / 2 + 0.5);
  ctx.restore();
}

function drawMagicalFooter(ctx, rect, b50, options, theme) {
  const { x, y, w } = rect;
  const { typography } = theme;
  const h = 42;

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, 14);
  ctx.fillStyle = '#1e7342';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#cfeb16';
  ctx.stroke();

  let leftTextX = x + 18;
  const logo = getThemeAsset('magical', 'logo');
  if (logo && logo.naturalWidth > 0) {
    const lh = 26;
    const lw = lh * (logo.naturalWidth / logo.naturalHeight);
    ctx.drawImage(logo, leftTextX, y + (h - lh) / 2, lw, lh);
    leftTextX += lw + 10;
  }

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 13px ${typography.fontFamily}`;
  ctx.textAlign = 'left';
  ctx.fillText(options.siteTitle || 'maimai DX B50', leftTextX, y + h / 2 + 0.5);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#cfeb16';
  ctx.font = `700 12.5px ${typography.fontFamily}`;
  ctx.fillText(`MAGiCAL Style · 產生時間：${formatExportTime(options.exportedAt)}`, x + w - 18, y + h / 2 + 0.5);
  ctx.restore();
}

function drawPrismB50Background(ctx, width, height) {
  const outerGrad = ctx.createLinearGradient(0, 0, width, height);
  outerGrad.addColorStop(0, '#38bdf8');
  outerGrad.addColorStop(0.38, '#818cf8');
  outerGrad.addColorStop(0.68, '#c084fc');
  outerGrad.addColorStop(1, '#22d3ee');
  ctx.fillStyle = outerGrad;
  ctx.fillRect(0, 0, width, height);

  const inset = 14;
  const innerW = width - inset * 2;
  const innerH = height - inset * 2;
  ctx.save();
  drawRoundedRectPath(ctx, inset, inset, innerW, innerH, 26);
  ctx.clip();

  const innerGrad = ctx.createRadialGradient(
    width * 0.25,
    height * 0.2,
    40,
    width * 0.5,
    height * 0.5,
    Math.max(width, height) * 0.8
  );
  innerGrad.addColorStop(0, '#e0f7ff');
  innerGrad.addColorStop(0.4, '#c7e9ff');
  innerGrad.addColorStop(0.75, '#dcd7ff');
  innerGrad.addColorStop(1, '#a5d8ff');
  ctx.fillStyle = innerGrad;
  ctx.fillRect(inset, inset, innerW, innerH);

  // 細緻稜鏡菱格紋
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 1;
  const step = 56;
  ctx.beginPath();
  for (let d = -height; d < width + height; d += step) {
    ctx.moveTo(d, 0);
    ctx.lineTo(d + height, height);
    ctx.moveTo(d, height);
    ctx.lineTo(d + height, 0);
  }
  ctx.stroke();
  ctx.restore();
}

function drawPrismSectionTitle(ctx, x, y, title, theme) {
  const { typography } = theme;
  ctx.save();
  const label = `◇  ${title}  ◇`;
  ctx.font = `800 18.5px ${typography.fontFamily}`;
  const textW = ctx.measureText(label).width;
  const pillW = textW + 32;
  const pillH = 34;
  const pillY = y + 3;

  drawRoundedRectPath(ctx, x, pillY, pillW, pillH, 17);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#7dd3fc';
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#162c5c';
  ctx.fillText(label, x + 16, pillY + pillH / 2 + 0.5);
  ctx.restore();
}

function drawPrismFooter(ctx, rect, b50, options, theme) {
  const { x, y, w } = rect;
  const { typography } = theme;
  const h = 40;

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, 20);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = '#93c5fd';
  ctx.stroke();

  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#162c5c';
  ctx.font = `700 13px ${typography.fontFamily}`;
  ctx.textAlign = 'left';
  ctx.fillText(options.siteTitle || 'maimai DX B50', x + 20, y + h / 2 + 0.5);

  ctx.textAlign = 'right';
  ctx.fillStyle = '#4b658f';
  ctx.font = `600 12.5px ${typography.fontFamily}`;
  ctx.fillText(`PRiSM Style · 產生時間：${formatExportTime(options.exportedAt)}`, x + w - 20, y + h / 2 + 0.5);
  ctx.restore();
}

export const CIRCLE_B50_THEME = Object.freeze({
  ...DEFAULT_WIREFRAME_THEME,
  id: 'circle',
  name: 'CiRCLE 官方星軌風格',
  description: '搭配 CiRCLE 網站主題的粉紫藍星軌背景、雙圓弧標題與膠囊頁尾。',
  palette: Object.freeze({
    ...DEFAULT_WIREFRAME_THEME.palette,
    canvasBg: '#ffbcd7',
    emptyCardBg: 'rgba(255, 255, 255, 0.72)',
    textPrimary: '#0b3871',
    textSecondary: '#4a6388',
    border: '#d7e2f4',
    borderStrong: '#f93eac',
  }),
  hooks: Object.freeze({
    drawBackground: drawCircleB50Background,
    drawHeader: null,
    drawSectionTitle: drawCircleSectionTitle,
    drawCard: null,
    drawFooter: drawCircleFooter,
  }),
});

export const MAGICAL_B50_THEME = Object.freeze({
  ...DEFAULT_WIREFRAME_THEME,
  id: 'magical',
  name: 'MAGiCAL 翡翠魔法風格',
  description: '搭配 MAGiCAL 網站主題的魔法王國城堡湖景背景、翡翠星芒標題框與森林綠頁尾。',
  palette: Object.freeze({
    ...DEFAULT_WIREFRAME_THEME.palette,
    canvasBg: '#3aadee',
    emptyCardBg: 'rgba(255, 255, 255, 0.78)',
    textPrimary: '#17466d',
    textSecondary: '#3d6b7c',
    border: '#9edec9',
    borderStrong: '#1e7342',
  }),
  hooks: Object.freeze({
    drawBackground: drawMagicalB50Background,
    drawHeader: null,
    drawSectionTitle: drawMagicalSectionTitle,
    drawCard: null,
    drawFooter: drawMagicalFooter,
  }),
});

export const PRISM_B50_THEME = Object.freeze({
  ...DEFAULT_WIREFRAME_THEME,
  id: 'prism',
  name: 'PRiSM 冰晶稜鏡風格',
  description: '搭配 PRiSM 網站主題的冰晶水藍菱格背景與藍紫膠囊標題。',
  palette: Object.freeze({
    ...DEFAULT_WIREFRAME_THEME.palette,
    canvasBg: '#c7e9ff',
    emptyCardBg: 'rgba(255, 255, 255, 0.75)',
    textPrimary: '#162c5c',
    textSecondary: '#4b658f',
    border: '#93c5fd',
    borderStrong: '#0ea5e9',
  }),
  hooks: Object.freeze({
    drawBackground: drawPrismB50Background,
    drawHeader: null,
    drawSectionTitle: drawPrismSectionTitle,
    drawCard: null,
    drawFooter: drawPrismFooter,
  }),
});

/** @type {Map<string, object>} */
const _themes = new Map([
  [CIRCLE_B50_THEME.id, CIRCLE_B50_THEME],
  [MAGICAL_B50_THEME.id, MAGICAL_B50_THEME],
  [PRISM_B50_THEME.id, PRISM_B50_THEME],
  [DEFAULT_WIREFRAME_THEME.id, DEFAULT_WIREFRAME_THEME],
]);

/**
 * 註冊新的 B50 圖片美術風格主題
 * @param {object} themeDef
 */
export function registerB50ImageTheme(themeDef) {
  if (!themeDef || typeof themeDef.id !== 'string' || !themeDef.id.trim()) {
    throw new Error('registerB50ImageTheme: 主題必須包含有效的 id');
  }
  const merged = {
    ...DEFAULT_WIREFRAME_THEME,
    ...themeDef,
    palette: {
      ...DEFAULT_WIREFRAME_THEME.palette,
      ...(themeDef.palette || {}),
      difficultyAccent: {
        ...DEFAULT_WIREFRAME_THEME.palette.difficultyAccent,
        ...(themeDef.palette?.difficultyAccent || {}),
      },
    },
    typography: {
      ...DEFAULT_WIREFRAME_THEME.typography,
      ...(themeDef.typography || {}),
    },
    layout: {
      ...DEFAULT_WIREFRAME_THEME.layout,
      ...(themeDef.layout || {}),
    },
    hooks: {
      ...DEFAULT_WIREFRAME_THEME.hooks,
      ...(themeDef.hooks || {}),
    },
  };
  _themes.set(merged.id, merged);
  return merged;
}

export function getB50ImageThemes() {
  return [..._themes.values()];
}

export function getB50ImageThemeById(id) {
  return _themes.get(id) || DEFAULT_WIREFRAME_THEME;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r || 0, Math.min(w, h) / 2));
  ctx.beginPath();
  if (radius === 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  const ellipsis = '…';
  let low = 0;
  let high = str.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = str.slice(0, mid) + ellipsis;
    if (ctx.measureText(candidate).width <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return str.slice(0, Math.max(0, low)) + ellipsis;
}

function formatExportTime(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function buildCoverCandidateUrls(imageName) {
  const raw = String(imageName || '').trim();
  if (!raw) return [];
  const primary = getJacketUrl(raw);
  const urls = [];
  if (primary) urls.push(primary);
  if (!/^https?:\/\//i.test(raw)) {
    const filename = /\.(jpg|jpeg|png|webp)$/i.test(raw) ? raw : `${raw}.jpg`;
    const secondary = `${CLOUDFRONT_COVER_BASE_URL}${encodeURIComponent(filename)}`;
    if (!urls.includes(secondary)) urls.push(secondary);
  }
  return urls;
}

function loadImageFromBlobUrl(blobUrl, timeoutMs = 5000) {
  return new Promise((resolve, reject) => {
    if (typeof Image === 'undefined') {
      reject(new Error('No Image constructor'));
      return;
    }
    const img = new Image();
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        reject(new Error('Image decode timeout'));
      }
    }, timeoutMs);
    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      reject(new Error('Image decode error'));
    };
    img.src = blobUrl;
  });
}

async function fetchCorsSafeImage(url, timeoutMs = 6000) {
  if (typeof fetch === 'function' && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
    try {
      const res = await fetch(url, {
        mode: 'cors',
        credentials: 'omit',
        cache: 'force-cache',
        signal: controller?.signal,
      });
      if (res.ok) {
        const blob = await res.blob();
        const objectUrl = URL.createObjectURL(blob);
        try {
          const img = await loadImageFromBlobUrl(objectUrl, timeoutMs);
          URL.revokeObjectURL(objectUrl);
          return img;
        } catch {
          URL.revokeObjectURL(objectUrl);
        }
      }
    } catch {
      // fallback to crossOrigin Image below
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  // Fallback：加上 ?cors=1 避開一般 <img> 非 CORS 磁碟快取碰撞
  if (typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(null);
    };
    const sep = url.includes('?') ? '&' : '?';
    img.src = `${url}${sep}cors=1`;
  });
}

async function loadCoverImageByName(imageName) {
  const key = String(imageName || '').trim();
  if (!key) return null;
  if (_coverCache.has(key)) {
    return _coverCache.get(key);
  }
  const urls = buildCoverCandidateUrls(key);
  for (const url of urls) {
    const img = await fetchCorsSafeImage(url);
    if (img && img.naturalWidth > 0 && img.naturalHeight > 0) {
      _coverCache.set(key, img);
      return img;
    }
  }
  _coverCache.set(key, null);
  return null;
}

/**
 * 預先並行載入目前 B50 內所有歌曲的曲繪圖片（CORS 安全，不汙染 Canvas）
 */
export async function preloadB50CoverImages(b50, { dataset = null, onProgress = null } = {}) {
  const iconsPromise = preloadB50OfficialIcons();
  const map = new Map();
  if (!b50) {
    await iconsPromise;
    return map;
  }

  const allItems =
    b50.layoutMode === 'combined-50'
      ? [...(b50.combined50 || [])]
      : [...(b50.b35 || []), ...(b50.b15 || [])];

  const uniqueNames = [];
  const seen = new Set();
  for (const item of allItems) {
    if (!item) continue;
    const name = resolveImageName(item, dataset);
    if (name && !seen.has(name)) {
      seen.add(name);
      uniqueNames.push(name);
    }
  }

  const total = uniqueNames.length;
  if (total === 0) {
    await iconsPromise;
    return map;
  }

  let done = 0;
  let cursor = 0;
  const concurrency = Math.min(8, total);

  const worker = async () => {
    while (cursor < total) {
      const currentName = uniqueNames[cursor++];
      const img = await loadCoverImageByName(currentName);
      if (img) map.set(currentName, img);
      done += 1;
      if (typeof onProgress === 'function') {
        onProgress(done, total);
      }
    }
  };

  await Promise.all([iconsPromise, ...Array.from({ length: concurrency }, () => worker())]);
  return map;
}

function drawCoverImageCropped(ctx, img, x, y, w, h) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) return false;

  const scale = Math.max(w / iw, h / ih);
  const sw = w / scale;
  const sh = h / scale;
  const sx = (iw - sw) / 2;
  const sy = (ih - sh) / 2;
  ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  return true;
}

/**
 * 繪製 FC / FC+ / AP / AP+ 圓形圖示徽章（高解析向量，仿 maimai DX 風格）
 */
function drawFcBadgeIcon(ctx, cx, cy, radius, fcStatus, typography) {
  const status = String(fcStatus || '').toLowerCase();
  if (!['fc', 'fc+', 'ap', 'ap+'].includes(status)) return false;

  const isAp = status.startsWith('ap');
  const isPlus = status.endsWith('+');
  const label = status.toUpperCase();

  ctx.save();
  // 外圍投影
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;

  // 漸層圓盤
  const grad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  if (status === 'ap+') {
    grad.addColorStop(0, '#fff066');
    grad.addColorStop(0.45, '#ff9d1a');
    grad.addColorStop(1, '#ff3d7f');
  } else if (status === 'ap') {
    grad.addColorStop(0, '#ffd447');
    grad.addColorStop(1, '#e85d04');
  } else if (status === 'fc+') {
    grad.addColorStop(0, '#62f57f');
    grad.addColorStop(1, '#0e9e42');
  } else {
    grad.addColorStop(0, '#3ae374');
    grad.addColorStop(1, '#10893e');
  }

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // 金屬外框
  ctx.shadowColor = 'transparent';
  ctx.lineWidth = isPlus ? 2 : 1.5;
  ctx.strokeStyle = isAp || isPlus ? '#fff3a8' : '#d8ffe3';
  ctx.stroke();

  // 上方高光弧
  ctx.beginPath();
  ctx.arc(cx, cy - radius * 0.12, radius * 0.72, Math.PI * 1.12, Math.PI * 1.88);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
  ctx.lineWidth = 1.4;
  ctx.stroke();

  // + 版本右上角星芒亮點
  if (isPlus) {
    const sx = cx + radius * 0.68;
    const sy = cy - radius * 0.68;
    ctx.fillStyle = '#fff9c4';
    ctx.beginPath();
    ctx.arc(sx, sy, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // 中央字樣
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `800 ${isPlus ? 8.5 : 9.5}px ${typography.fontFamily}`;
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = isAp ? 'rgba(110, 32, 0, 0.9)' : 'rgba(6, 58, 22, 0.9)';
  ctx.strokeText(label, cx, cy + 0.5);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, cx, cy + 0.5);

  ctx.restore();
  return true;
}

/**
 * 繪製 FS / FS+ / FDX / FDX+ 圓形圖示徽章
 */
function drawFsBadgeIcon(ctx, cx, cy, radius, fsStatus, typography) {
  const status = String(fsStatus || '').toLowerCase();
  if (!['fs', 'fs+', 'fdx', 'fdx+'].includes(status)) return false;

  const isFdx = status.startsWith('fdx');
  const isPlus = status.endsWith('+');
  const label = status.toUpperCase();

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;

  const grad = ctx.createLinearGradient(cx - radius, cy - radius, cx + radius, cy + radius);
  if (status === 'fdx+') {
    grad.addColorStop(0, '#fff275');
    grad.addColorStop(0.5, '#ff9f1c');
    grad.addColorStop(1, '#d9480f');
  } else if (status === 'fdx') {
    grad.addColorStop(0, '#ffc947');
    grad.addColorStop(1, '#db6500');
  } else if (status === 'fs+') {
    grad.addColorStop(0, '#6ce5ff');
    grad.addColorStop(1, '#0b66d1');
  } else {
    grad.addColorStop(0, '#4dc3ff');
    grad.addColorStop(1, '#1557b0');
  }

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = isPlus ? 2 : 1.5;
  ctx.strokeStyle = isFdx ? '#fff0a6' : '#d6f4ff';
  ctx.stroke();

  if (isPlus) {
    ctx.fillStyle = '#fff9c4';
    ctx.beginPath();
    ctx.arc(cx + radius * 0.68, cy - radius * 0.68, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const fontSize = label.length >= 4 ? 7 : label.length === 3 ? 7.8 : 9.2;
  ctx.font = `800 ${fontSize}px ${typography.fontFamily}`;
  ctx.lineWidth = 2.2;
  ctx.strokeStyle = isFdx ? 'rgba(115, 38, 0, 0.9)' : 'rgba(6, 40, 96, 0.9)';
  ctx.strokeText(label, cx, cy + 0.5);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(label, cx, cy + 0.5);

  ctx.restore();
  return true;
}

/**
 * 繪製 maimai DX 風格 4 角菱星（DX 星數 ✦1～✦5）
 * - 1~2 星：翠綠菱星
 * - 3~4 星：橘金菱星
 * - 5 星：彩虹炫金菱星
 */
function drawDxStarIcon(ctx, cx, cy, radius, dxStars, typography) {
  const stars = Number(dxStars);
  if (!Number.isFinite(stars) || stars < 1 || stars > 5) return false;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.6)';
  ctx.shadowBlur = 3;
  ctx.shadowOffsetY = 1;

  // 四角星形路徑（微內凹菱星）
  const rOut = radius * 1.08;
  const rCtrl = radius * 0.38;
  ctx.beginPath();
  ctx.moveTo(cx, cy - rOut);
  ctx.quadraticCurveTo(cx + rCtrl, cy - rCtrl, cx + rOut, cy);
  ctx.quadraticCurveTo(cx + rCtrl, cy + rCtrl, cx, cy + rOut);
  ctx.quadraticCurveTo(cx - rCtrl, cy + rCtrl, cx - rOut, cy);
  ctx.quadraticCurveTo(cx - rCtrl, cy - rCtrl, cx, cy - rOut);
  ctx.closePath();

  const grad = ctx.createLinearGradient(cx - rOut, cy - rOut, cx + rOut, cy + rOut);
  if (stars >= 5) {
    grad.addColorStop(0, '#fff275');
    grad.addColorStop(0.35, '#ff77c8');
    grad.addColorStop(0.7, '#64e3ff');
    grad.addColorStop(1, '#ffe66d');
  } else if (stars >= 3) {
    grad.addColorStop(0, '#ffe45e');
    grad.addColorStop(0.55, '#ff9500');
    grad.addColorStop(1, '#d94f00');
  } else {
    grad.addColorStop(0, '#8aff70');
    grad.addColorStop(0.55, '#29cc48');
    grad.addColorStop(1, '#0d8a2c');
  }
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = stars >= 5 ? '#ffffff' : stars >= 3 ? '#fff3b0' : '#dcffe2';
  ctx.stroke();

  // 中央星數數字
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `900 10.5px ${typography.monoFamily}`;
  ctx.lineWidth = 2.6;
  ctx.strokeStyle =
    stars >= 5 ? 'rgba(60, 20, 80, 0.92)' : stars >= 3 ? 'rgba(110, 38, 0, 0.92)' : 'rgba(5, 62, 20, 0.92)';
  ctx.strokeText(String(stars), cx, cy + 0.5);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(stars), cx, cy + 0.5);

  ctx.restore();
  return true;
}

function drawDefaultBackground(ctx, width, height, theme) {
  ctx.fillStyle = theme.palette.canvasBg;
  ctx.fillRect(0, 0, width, height);
}

/** @type {Map<string, HTMLImageElement | null>} */
const _dataUrlImgCache = new Map();

function loadDataUrlImage(dataUrl, timeoutMs = 4000) {
  const key = typeof dataUrl === 'string' ? dataUrl.trim() : '';
  if (!key) return Promise.resolve(null);
  if (_dataUrlImgCache.has(key)) return Promise.resolve(_dataUrlImgCache.get(key));
  return new Promise((resolve) => {
    if (typeof Image === 'undefined') {
      resolve(null);
      return;
    }
    const img = new Image();
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(null);
      }
    }, timeoutMs);
    img.onload = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      const valid = img.naturalWidth > 0 ? img : null;
      _dataUrlImgCache.set(key, valid);
      resolve(valid);
    };
    img.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      _dataUrlImgCache.set(key, null);
      resolve(null);
    };
    img.src = key;
  });
}

/**
 * 將玩家收藏 Base64 Data URL（頭像／姓名框橫幅／背景框／Rating框／段位／階級）預先解碼為 Image 物件
 */
export async function preloadPlayerCollectionImages(player = null) {
  if (!player || typeof player !== 'object') {
    return {
      iconImg: null,
      plateImg: null,
      frameImg: null,
      ratingBaseImg: null,
      courseRankImg: null,
      classRankImg: null,
    };
  }
  const [iconImg, plateImg, frameImg, ratingBaseImg, courseRankImg, classRankImg] =
    await Promise.all([
      loadDataUrlImage(player.iconDataUrl),
      loadDataUrlImage(player.plateDataUrl),
      loadDataUrlImage(player.frameDataUrl),
      loadDataUrlImage(player.ratingBaseDataUrl),
      loadDataUrlImage(player.courseRankDataUrl),
      loadDataUrlImage(player.classRankDataUrl),
    ]);
  return { iconImg, plateImg, frameImg, ratingBaseImg, courseRankImg, classRankImg };
}

function resolveCachedPlayerAssets(player, providedAssets) {
  if (providedAssets && typeof providedAssets === 'object') return providedAssets;
  if (!player || typeof player !== 'object') return {};
  return {
    iconImg: _dataUrlImgCache.get(player.iconDataUrl || '') || null,
    plateImg: _dataUrlImgCache.get(player.plateDataUrl || '') || null,
    frameImg: _dataUrlImgCache.get(player.frameDataUrl || '') || null,
    ratingBaseImg: _dataUrlImgCache.get(player.ratingBaseDataUrl || '') || null,
    courseRankImg: _dataUrlImgCache.get(player.courseRankDataUrl || '') || null,
    classRankImg: _dataUrlImgCache.get(player.classRankDataUrl || '') || null,
  };
}

function drawTrophyPill(ctx, x, y, w, h, text, rarity, typography) {
  const r = h / 2;
  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, r);
  const grad = ctx.createLinearGradient(x, y, x + w, y);
  const kind = String(rarity || 'normal').toLowerCase();
  if (kind === 'rainbow') {
    grad.addColorStop(0, '#ff8fab');
    grad.addColorStop(0.25, '#ffd166');
    grad.addColorStop(0.5, '#72efdd');
    grad.addColorStop(0.75, '#74c0fc');
    grad.addColorStop(1, '#d0bfff');
  } else if (kind === 'gold') {
    grad.addColorStop(0, '#fff3a1');
    grad.addColorStop(0.5, '#ffd43b');
    grad.addColorStop(1, '#f08c00');
  } else if (kind === 'silver') {
    grad.addColorStop(0, '#f1f5ff');
    grad.addColorStop(0.5, '#c2d4f0');
    grad.addColorStop(1, '#8ea8cf');
  } else if (kind === 'bronze') {
    grad.addColorStop(0, '#f5c293');
    grad.addColorStop(0.5, '#d98a4e');
    grad.addColorStop(1, '#a65421');
  } else {
    grad.addColorStop(0, '#f8f9fa');
    grad.addColorStop(0.5, '#e2e6ee');
    grad.addColorStop(1, '#cfd6e2');
  }
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = `700 13px ${typography.fontFamily}`;
  ctx.fillStyle = kind === 'bronze' ? '#ffffff' : '#1b2030';
  if (kind === 'bronze') {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 2;
  }
  ctx.fillText(truncateText(ctx, text, w - 24), x + w / 2, y + h / 2 + 0.5);
  ctx.restore();
}

function drawDefaultHeader(ctx, rect, b50, options, theme) {
  const { x, y, w, h } = rect;
  const { typography } = theme;
  const player = options.player || {};
  const assets = resolveCachedPlayerAssets(player, options.playerAssets);
  const bannerRadius = 14;

  ctx.save();
  drawRoundedRectPath(ctx, x, y, w, h, bannerRadius);
  ctx.clip();

  // 1. 頂部橫條背景（優先顯示玩家裝備的姓名框橫幅 Plate，其次背景框 Frame，無則深色漸層）
  const bannerImg = assets.plateImg || assets.frameImg || null;
  let hasBanner = false;
  if (bannerImg) {
    try {
      hasBanner = drawCoverImageCropped(ctx, bannerImg, x, y, w, h);
    } catch {
      hasBanner = false;
    }
  }
  if (!hasBanner) {
    const bgGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    bgGrad.addColorStop(0, '#2c3248');
    bgGrad.addColorStop(0.55, '#202538');
    bgGrad.addColorStop(1, '#141826');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(x, y, w, h);
  }

  // 半透明深色遮罩（兼顧橫幅圖案辨識與文字清晰度）
  const scrim = ctx.createLinearGradient(x, y, x + w, y);
  scrim.addColorStop(0, hasBanner ? 'rgba(14, 18, 30, 0.46)' : 'rgba(14, 18, 30, 0.12)');
  scrim.addColorStop(0.48, hasBanner ? 'rgba(14, 18, 30, 0.58)' : 'rgba(14, 18, 30, 0.22)');
  scrim.addColorStop(1, hasBanner ? 'rgba(10, 14, 24, 0.78)' : 'rgba(10, 14, 24, 0.42)');
  ctx.fillStyle = scrim;
  ctx.fillRect(x, y, w, h);

  // 2. 左側玩家頭像（116×116 圓角方框）
  const avatarSize = 116;
  const avatarX = x + 18;
  const avatarY = y + Math.round((h - avatarSize) / 2);
  ctx.save();
  drawRoundedRectPath(ctx, avatarX, avatarY, avatarSize, avatarSize, 12);
  ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
  ctx.shadowBlur = 8;
  ctx.shadowOffsetY = 2;
  ctx.fillStyle = 'rgba(20, 24, 38, 0.72)';
  ctx.fill();
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, avatarX, avatarY, avatarSize, avatarSize, 12);
  ctx.clip();
  let hasAvatar = false;
  if (assets.iconImg) {
    try {
      hasAvatar = drawCoverImageCropped(ctx, assets.iconImg, avatarX, avatarY, avatarSize, avatarSize);
    } catch {
      hasAvatar = false;
    }
  }
  if (!hasAvatar) {
    const phGrad = ctx.createLinearGradient(avatarX, avatarY, avatarX + avatarSize, avatarY + avatarSize);
    phGrad.addColorStop(0, '#495375');
    phGrad.addColorStop(1, '#262c42');
    ctx.fillStyle = phGrad;
    ctx.fillRect(avatarX, avatarY, avatarSize, avatarSize);
    const initial = (options.playerName || player.name || 'P').trim().slice(0, 1).toUpperCase();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.font = `800 44px ${typography.fontFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initial || '♪', avatarX + avatarSize / 2, avatarY + avatarSize / 2 + 2);
  }
  ctx.restore();

  ctx.save();
  drawRoundedRectPath(ctx, avatarX, avatarY, avatarSize, avatarSize, 12);
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.stroke();
  ctx.restore();

  // 3. 頭像右側：稱號膠囊 ＋ 玩家名條 ＋ 官方 Rating／段位／階級徽章列
  const infoX = avatarX + avatarSize + 18;
  const infoW = 390;
  const playerLabel = (options.playerName || player.name || 'Player').trim() || 'Player';
  const trophyLabel = player.trophyText
    ? player.trophyText
    : b50.isFiltered
      ? 'maimai DX Filtered B50'
      : 'maimai DX B50 Summary';

  drawTrophyPill(ctx, infoX, y + 17, infoW, 26, trophyLabel, player.trophyRarity, typography);

  // 玩家名稱膠囊條
  ctx.save();
  drawRoundedRectPath(ctx, infoX, y + 51, infoW, 40, 10);
  ctx.fillStyle = 'rgba(12, 16, 28, 0.72)';
  ctx.fill();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 22px ${typography.fontFamily}`;
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 4;
  ctx.fillText(truncateText(ctx, playerLabel, infoW - 24), infoX + infoW / 2, y + 71);
  ctx.restore();

  // 官方徽章列（Rating 底框 ＋ 段位 ＋ 友人階級）
  const badgeRowY = y + 100;
  const badgeH = 34;
  let badgeX = infoX;

  if (assets.ratingBaseImg && assets.ratingBaseImg.naturalWidth > 0) {
    const rw = Math.round(badgeH * (assets.ratingBaseImg.naturalWidth / assets.ratingBaseImg.naturalHeight));
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 4;
    ctx.drawImage(assets.ratingBaseImg, badgeX, badgeRowY, rw, badgeH);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 3;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff5c0';
    ctx.font = `800 17px ${typography.monoFamily}`;
    ctx.fillText(String(b50.totalRating), badgeX + rw - 12, badgeRowY + badgeH / 2 + 1);
    ctx.restore();
    badgeX += rw + 10;
  } else {
    const pillW = 128;
    ctx.save();
    drawRoundedRectPath(ctx, badgeX, badgeRowY + 2, pillW, badgeH - 4, 8);
    ctx.fillStyle = 'rgba(16, 22, 38, 0.78)';
    ctx.fill();
    ctx.lineWidth = 1.2;
    ctx.strokeStyle = 'rgba(255, 224, 102, 0.75)';
    ctx.stroke();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffe066';
    ctx.font = `800 14px ${typography.monoFamily}`;
    ctx.fillText(`RT ${b50.totalRating}`, badgeX + pillW / 2, badgeRowY + badgeH / 2);
    ctx.restore();
    badgeX += pillW + 10;
  }

  if (assets.courseRankImg && assets.courseRankImg.naturalWidth > 0) {
    const cw = Math.round(badgeH * (assets.courseRankImg.naturalWidth / assets.courseRankImg.naturalHeight));
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 4;
    ctx.drawImage(assets.courseRankImg, badgeX, badgeRowY, cw, badgeH);
    ctx.restore();
    badgeX += cw + 10;
  }

  if (assets.classRankImg && assets.classRankImg.naturalWidth > 0) {
    const clw = Math.round(badgeH * (assets.classRankImg.naturalWidth / assets.classRankImg.naturalHeight));
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 4;
    ctx.drawImage(assets.classRankImg, badgeX, badgeRowY, clw, badgeH);
    ctx.restore();
  }

  // 4. 右側統計總覽（B15 / B35 / Total ＋ 區域版本資訊）
  const b15VerText =
    Array.isArray(b50.b15Versions) && b50.b15Versions.length > 0
      ? b50.b15Versions.join(' + ')
      : b50.currentVersion || '-';
  const rightEdge = x + w - 24;

  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
  ctx.shadowBlur = 4;
  ctx.shadowOffsetY = 1;

  // 右上角區域與版本摘要
  const metaInfo =
    b50.layoutMode === 'combined-50'
      ? `區域：${String(b50.region || 'intl').toUpperCase()}｜分組：合併取前 50 首`
      : `區域：${String(b50.region || 'intl').toUpperCase()}｜B15 版本：${b15VerText}`;
  ctx.textAlign = 'right';
  ctx.textBaseline = 'top';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.font = `500 12.5px ${typography.fontFamily}`;
  ctx.fillText(truncateText(ctx, metaInfo, 560), rightEdge, y + 14);

  if (b50.isFiltered && b50.filterSummary) {
    ctx.fillStyle = '#ffe066';
    ctx.font = `600 12px ${typography.fontFamily}`;
    ctx.fillText(truncateText(ctx, `篩選：${b50.filterSummary}`, 560), rightEdge, y + 32);
  }

  const statTopY = b50.isFiltered && b50.filterSummary ? y + 54 : y + 48;
  if (b50.layoutMode === 'combined-50') {
    const cnt = (b50.combined50 || []).length;
    const avgAll = cnt > 0 ? (b50.totalRating / cnt).toFixed(2) : '0.00';

    // 左欄：入榜曲數與地板
    const colMidX = rightEdge - 220;
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 32px ${typography.monoFamily}`;
    ctx.fillText(`${cnt} / 50`, colMidX, statTopY + 6);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.font = `500 12.5px ${typography.fontFamily}`;
    ctx.fillText(`地板 ${b50.combinedFloor || 0}｜符合 ${b50.matchedRecordCount || cnt} 筆`, colMidX, statTopY + 46);
    ctx.fillText('Best 50（合併）', colMidX, statTopY + 66);

    // 右欄：Total
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 44px ${typography.monoFamily}`;
    ctx.fillText(String(b50.totalRating), rightEdge, statTopY - 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
    ctx.font = `600 13px ${typography.monoFamily}`;
    ctx.fillText(`平均 ${avgAll}`, rightEdge, statTopY + 48);
    ctx.font = `600 13px ${typography.fontFamily}`;
    ctx.fillText('Total Rating', rightEdge, statTopY + 67);
  } else {
    const b15Cnt = (b50.b15 || []).length;
    const b35Cnt = (b50.b35 || []).length;
    const totalCnt = b15Cnt + b35Cnt;
    const avg15 = b15Cnt > 0 ? (b50.b15Total / b15Cnt).toFixed(2) : '0.00';
    const avg35 = b35Cnt > 0 ? (b50.b35Total / b35Cnt).toFixed(2) : '0.00';
    const avgAll = totalCnt > 0 ? (b50.totalRating / totalCnt).toFixed(2) : '0.00';

    const colB15X = rightEdge - 390;
    const colB35X = rightEdge - 205;

    // B15
    ctx.textAlign = 'right';
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 32px ${typography.monoFamily}`;
    ctx.fillText(String(b50.b15Total), colB15X, statTopY + 6);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.font = `500 12.5px ${typography.monoFamily}`;
    ctx.fillText(`avg ${avg15} · 底 ${b50.b15Floor}`, colB15X, statTopY + 46);
    ctx.font = `600 13px ${typography.fontFamily}`;
    ctx.fillText('B15 現行', colB15X, statTopY + 66);

    // B35
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 32px ${typography.monoFamily}`;
    ctx.fillText(String(b50.b35Total), colB35X, statTopY + 6);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.font = `500 12.5px ${typography.monoFamily}`;
    ctx.fillText(`avg ${avg35} · 底 ${b50.b35Floor}`, colB35X, statTopY + 46);
    ctx.font = `600 13px ${typography.fontFamily}`;
    ctx.fillText('B35 舊版', colB35X, statTopY + 66);

    // Total
    ctx.fillStyle = '#ffffff';
    ctx.font = `800 44px ${typography.monoFamily}`;
    ctx.fillText(String(b50.totalRating), rightEdge, statTopY - 2);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.font = `600 13px ${typography.monoFamily}`;
    ctx.fillText(`avg ${avgAll}`, rightEdge, statTopY + 48);
    ctx.font = `600 13px ${typography.fontFamily}`;
    ctx.fillText('Total Rating', rightEdge, statTopY + 67);
  }
  ctx.restore();

  ctx.restore();

  // 橫條外框細描邊
  ctx.save();
  drawRoundedRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, bannerRadius);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = 'rgba(34, 34, 34, 0.85)';
  ctx.stroke();
  ctx.restore();
}

function drawDefaultCard(ctx, rect, item, rankNumber, theme, coverImage = null, iconMap = null) {
  const { x, y, w, h } = rect;
  const { palette, typography } = theme;
  const cardRadius = 6;

  if (!item) {
    drawRoundedRectPath(ctx, x, y, w, h, theme.layout.borderRadius);
    ctx.fillStyle = palette.emptyCardBg;
    ctx.fill();
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.border;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = palette.textSecondary;
    ctx.font = `400 13px ${typography.monoFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`#${rankNumber} (空位)`, x + w / 2, y + h / 2);
    return;
  }

  const diffKey = String(item.difficulty || 'master').toLowerCase();
  const diffStyle = DIFF_STYLES[diffKey] || DIFF_STYLES.master;

  ctx.save();
  // 1. 卡片圓角裁切區域
  drawRoundedRectPath(ctx, x, y, w, h, cardRadius);
  ctx.clip();

  // 2. 曲繪封面背景（或難度深色漸層備援）
  let hasCover = false;
  if (coverImage) {
    try {
      hasCover = drawCoverImageCropped(ctx, coverImage, x, y, w, h);
    } catch {
      hasCover = false;
    }
  }
  if (!hasCover) {
    const bgGrad = ctx.createLinearGradient(x, y, x + w, y + h);
    bgGrad.addColorStop(0, diffStyle.dark);
    bgGrad.addColorStop(1, '#141724');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(x, y, w, h);
  }

  // 3. 深色漸層遮罩（兼顧曲繪顯示與白字清晰對比）
  const scrim = ctx.createLinearGradient(x, y, x, y + h);
  scrim.addColorStop(0, hasCover ? 'rgba(12, 15, 24, 0.62)' : 'rgba(12, 15, 24, 0.25)');
  scrim.addColorStop(0.42, hasCover ? 'rgba(12, 15, 24, 0.36)' : 'rgba(12, 15, 24, 0.18)');
  scrim.addColorStop(0.72, hasCover ? 'rgba(10, 12, 20, 0.72)' : 'rgba(10, 12, 20, 0.45)');
  scrim.addColorStop(1, hasCover ? 'rgba(8, 10, 18, 0.90)' : 'rgba(8, 10, 18, 0.75)');
  ctx.fillStyle = scrim;
  ctx.fillRect(x, y, w, h);

  // 4. 頂部難度識別色條
  ctx.fillStyle = diffStyle.bg;
  ctx.fillRect(x, y, w, 3.5);

  // 5. 右上角 DX / STD 難度色標籤（比照參考圖風格）
  const typeText = String(item.type || 'dx').toUpperCase();
  const tagW = typeText.length >= 3 ? 38 : 32;
  const tagH = 20;
  const tagX = x + w - tagW;
  const tagY = y;
  ctx.fillStyle = diffStyle.bg;
  ctx.beginPath();
  ctx.moveTo(tagX, tagY);
  ctx.lineTo(x + w, tagY);
  ctx.lineTo(x + w, tagY + tagH);
  ctx.lineTo(tagX + 5, tagY + tagH);
  ctx.quadraticCurveTo(tagX, tagY + tagH, tagX, tagY + tagH - 5);
  ctx.closePath();
  ctx.fill();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = diffStyle.text;
  ctx.font = `800 11px ${typography.monoFamily}`;
  ctx.fillText(typeText, tagX + tagW / 2, tagY + tagH / 2 + 0.5);

  const innerX = x + 10;
  const innerRight = x + w - 10;
  const titleMaxW = w - tagW - 18;

  // 共用文字陰影（讓曲繪上的白字極清晰）
  const setTextShadow = (blur = 4) => {
    ctx.shadowColor = 'rgba(0, 0, 0, 0.88)';
    ctx.shadowBlur = blur;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 1;
  };
  const clearShadow = () => {
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
  };

  // 6. 第一列：#排名 ＋ 遊玩次數（左上）
  setTextShadow(3);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
  ctx.font = `700 11px ${typography.monoFamily}`;
  const playCountSuffix =
    typeof item.playCount === 'number' && Number.isFinite(item.playCount)
      ? `  · 遊玩 ${item.playCount} 次`
      : '';
  ctx.fillText(truncateText(ctx, `#${rankNumber}${playCountSuffix}`, titleMaxW), innerX, y + 7);

  // 7. 第二列：曲名
  setTextShadow(4);
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 14px ${typography.fontFamily}`;
  ctx.fillText(truncateText(ctx, item.title, titleMaxW), innerX, y + 23);

  // 8. 第三列：官方圖示徽章列（FC/AP 官方素材 ＋ FS/FDX 官方素材 ＋ DX 星數官方素材；若未載入則自動退回向量徽章）
  clearShadow();
  const badgeCenterY = y + 54;
  const badgeRadius = 11;
  const iconH = 25;
  const starH = 24;
  let badgeLeftX = innerX;
  const badgeGap = 4;

  const fcKey = String(item.fcStatus || '').toLowerCase();
  if (fcKey) {
    const fcSprite = getOfficialIcon(`fc:${fcKey}`, iconMap);
    if (fcSprite) {
      const drawnW = drawSpriteContainHeight(ctx, fcSprite, badgeLeftX, badgeCenterY, iconH);
      if (drawnW > 0) badgeLeftX += drawnW + badgeGap;
    } else if (drawFcBadgeIcon(ctx, badgeLeftX + badgeRadius, badgeCenterY, badgeRadius, fcKey, typography)) {
      badgeLeftX += badgeRadius * 2 + badgeGap;
    }
  }

  const fsKey = String(item.fsStatus || '').toLowerCase();
  if (fsKey) {
    const fsSprite = getOfficialIcon(`fs:${fsKey}`, iconMap);
    if (fsSprite) {
      const drawnW = drawSpriteContainHeight(ctx, fsSprite, badgeLeftX, badgeCenterY, iconH);
      if (drawnW > 0) badgeLeftX += drawnW + badgeGap;
    } else if (drawFsBadgeIcon(ctx, badgeLeftX + badgeRadius, badgeCenterY, badgeRadius, fsKey, typography)) {
      badgeLeftX += badgeRadius * 2 + badgeGap;
    }
  }

  const dxStarNum = Number(item.dxStars);
  if (Number.isFinite(dxStarNum) && dxStarNum >= 1 && dxStarNum <= 5) {
    const starSprite = getOfficialIcon(`star:${dxStarNum}`, iconMap);
    if (starSprite) {
      const drawnW = drawSpriteContainHeight(ctx, starSprite, badgeLeftX, badgeCenterY, starH);
      if (drawnW > 0) badgeLeftX += drawnW + badgeGap;
    } else if (drawDxStarIcon(ctx, badgeLeftX + badgeRadius, badgeCenterY, badgeRadius, dxStarNum, typography)) {
      badgeLeftX += badgeRadius * 2 + badgeGap;
    }
  }

  // 9. 底部資訊（左下達成率＋官方評價圖示｜右下定數＋大字 Rating）
  setTextShadow(4);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 13.5px ${typography.monoFamily}`;
  ctx.fillText(`${Number(item.achievement).toFixed(4)}%`, innerX, y + 73);

  const rankStr = String(item.rank || '').toUpperCase();
  const rankSprite = rankStr ? getOfficialIcon(`rank:${rankStr}`, iconMap) : null;
  if (rankSprite) {
    clearShadow();
    drawSpriteContainHeight(ctx, rankSprite, innerX - 1, y + 104, 24);
  } else {
    ctx.font = `800 18px ${typography.fontFamily}`;
    ctx.fillStyle = '#ffffff';
    ctx.fillText(item.rank || '-', innerX, y + 93);
  }

  // 右下：定數在上、大字 Rating 在下
  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.font = `700 13px ${typography.monoFamily}`;
  ctx.fillText(Number(item.constant).toFixed(1), innerRight, y + 72);

  setTextShadow(5);
  ctx.fillStyle = '#ffffff';
  ctx.font = `800 28px ${typography.monoFamily}`;
  ctx.fillText(String(item.rating), innerRight, y + 86);

  ctx.restore();

  // 10. 卡片外框細描邊（對應難度色）
  ctx.save();
  drawRoundedRectPath(ctx, x + 0.5, y + 0.5, w - 1, h - 1, cardRadius);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = diffStyle.border;
  ctx.stroke();
  ctx.restore();
}

function drawDefaultFooter(ctx, rect, b50, options, theme) {
  const { x, y, w } = rect;
  const { palette, typography } = theme;

  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineWidth = 1;
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.fillStyle = palette.textSecondary;
  ctx.font = `400 13px ${typography.fontFamily}`;

  ctx.textAlign = 'left';
  ctx.fillText(options.siteTitle || 'maimai DX B50', x, y + 12);

  ctx.textAlign = 'right';
  ctx.fillText(`產生時間：${formatExportTime(options.exportedAt)}`, x + w, y + 12);
}

/**
 * 計算畫布總尺寸（邏輯像素，未乘 scale）
 */
export function calculateB50CanvasMetrics(
  theme = DEFAULT_WIREFRAME_THEME,
  layoutMode = 'standard'
) {
  const {
    padding,
    columns,
    cardWidth,
    cardHeight,
    gapX,
    gapY,
    headerHeight,
    sectionTitleHeight,
    sectionGap,
    footerHeight,
  } = theme.layout;

  const contentWidth = columns * cardWidth + (columns - 1) * gapX;
  const width = padding * 2 + contentWidth;

  if (layoutMode === 'combined-50') {
    const rows50 = Math.ceil(50 / columns);
    const grid50H = rows50 * cardHeight + (rows50 - 1) * gapY;
    const height =
      padding +
      headerHeight +
      sectionGap +
      sectionTitleHeight +
      grid50H +
      sectionGap +
      footerHeight +
      padding;
    return { width, height, contentWidth, grid50H };
  }

  const b35Rows = Math.ceil(35 / columns);
  const b15Rows = Math.ceil(15 / columns);
  const b35GridH = b35Rows * cardHeight + (b35Rows - 1) * gapY;
  const b15GridH = b15Rows * cardHeight + (b15Rows - 1) * gapY;

  const height =
    padding +
    headerHeight +
    sectionGap +
    sectionTitleHeight +
    b35GridH +
    sectionGap +
    sectionTitleHeight +
    b15GridH +
    sectionGap +
    footerHeight +
    padding;

  return { width, height, contentWidth, b35GridH, b15GridH };
}

/**
 * 將 computeB50() 的結果渲染至指定（或新建的）HTMLCanvasElement（同步繪製，使用已快取或傳入的 coverMap）
 */
export function renderB50ToCanvas(b50, options = {}) {
  const theme = getB50ImageThemeById(options.themeId);
  const { layout, palette, typography, hooks } = theme;
  const layoutMode = b50?.layoutMode === 'combined-50' ? 'combined-50' : 'standard';
  const metrics = calculateB50CanvasMetrics(theme, layoutMode);
  const coverMap = options.coverMap instanceof Map ? options.coverMap : null;
  const iconMap = options.iconMap instanceof Map ? options.iconMap : null;
  const dataset = options.dataset || null;

  const canvas = options.canvas || document.createElement('canvas');
  canvas.width = Math.round(metrics.width * layout.scale);
  canvas.height = Math.round(metrics.height * layout.scale);

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(layout.scale, layout.scale);

  // 1. 背景（不動）
  if (typeof hooks.drawBackground === 'function') {
    hooks.drawBackground(ctx, metrics.width, metrics.height, theme, b50, options);
  } else {
    drawDefaultBackground(ctx, metrics.width, metrics.height, theme);
  }

  let cursorY = layout.padding;

  // 2. 頁首總覽（不動）
  const headerRect = {
    x: layout.padding,
    y: cursorY,
    w: metrics.contentWidth,
    h: layout.headerHeight,
  };
  if (typeof hooks.drawHeader === 'function') {
    hooks.drawHeader(ctx, headerRect, b50, options, theme);
  } else {
    drawDefaultHeader(ctx, headerRect, b50, options, theme);
  }
  cursorY += layout.headerHeight + layout.sectionGap;

  const resolveCoverForItem = (item) => {
    if (!item) return null;
    const name = resolveImageName(item, dataset);
    if (!name) return null;
    if (coverMap && coverMap.has(name)) return coverMap.get(name);
    if (_coverCache.has(name)) return _coverCache.get(name);
    return null;
  };

  const drawGridSection = (title, items, slotCount) => {
    if (typeof hooks.drawSectionTitle === 'function') {
      hooks.drawSectionTitle(ctx, layout.padding, cursorY, title, theme, b50);
    } else {
      ctx.textBaseline = 'top';
      ctx.textAlign = 'left';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = `700 20px ${typography.fontFamily}`;
      ctx.fillText(title, layout.padding, cursorY + 8);
    }
    cursorY += layout.sectionTitleHeight;

    for (let i = 0; i < slotCount; i++) {
      const col = i % layout.columns;
      const row = Math.floor(i / layout.columns);
      const cardRect = {
        x: layout.padding + col * (layout.cardWidth + layout.gapX),
        y: cursorY + row * (layout.cardHeight + layout.gapY),
        w: layout.cardWidth,
        h: layout.cardHeight,
      };
      const item = items[i] || null;
      const coverImg = resolveCoverForItem(item);
      if (typeof hooks.drawCard === 'function') {
        hooks.drawCard(ctx, cardRect, item, i + 1, theme, b50, coverImg, iconMap);
      } else {
        drawDefaultCard(ctx, cardRect, item, i + 1, theme, coverImg, iconMap);
      }
    }

    const totalRows = Math.ceil(slotCount / layout.columns);
    cursorY += totalRows * layout.cardHeight + (totalRows - 1) * layout.gapY + layout.sectionGap;
  };

  if (layoutMode === 'combined-50') {
    const items50 = b50.combined50 || [];
    drawGridSection(
      `Best 50（合併前 50 首）  總計：${b50.totalRating}（${items50.length} / 50）`,
      items50,
      50
    );
  } else {
    // 3. B35 舊版本區塊
    drawGridSection(
      `Best 35（舊版本）  小計：${b50.b35Total}（${b50.b35.length} / 35）`,
      b50.b35 || [],
      35
    );

    // 4. B15 現行版本區塊
    const b15VerLabel =
      Array.isArray(b50.b15Versions) && b50.b15Versions.length > 0
        ? b50.b15Versions.join(' + ')
        : b50.currentVersion || '-';
    drawGridSection(
      `Best 15（現行版本：${b15VerLabel}）  小計：${b50.b15Total}（${b50.b15.length} / 15）`,
      b50.b15 || [],
      15
    );
  }

  // 5. 頁尾（不動）
  const footerRect = {
    x: layout.padding,
    y: cursorY,
    w: metrics.contentWidth,
    h: layout.footerHeight,
  };
  if (typeof hooks.drawFooter === 'function') {
    hooks.drawFooter(ctx, footerRect, b50, options, theme);
  } else {
    drawDefaultFooter(ctx, footerRect, b50, options, theme);
  }

  ctx.restore();
  return canvas;
}

/**
 * 預載所有曲繪後再進行完整渲染（供匯出對話框與 PNG 下載使用）
 */
export async function renderB50ToCanvasAsync(b50, options = {}) {
  const [coverMap, playerAssets] = await Promise.all([
    preloadB50CoverImages(b50, {
      dataset: options.dataset || null,
      onProgress: options.onProgress || null,
    }),
    preloadPlayerCollectionImages(options.player || null),
    preloadB50ThemeImages(options.themeId || DEFAULT_WIREFRAME_THEME.id),
  ]);
  return renderB50ToCanvas(b50, {
    ...options,
    coverMap,
    playerAssets,
  });
}

/**
 * 將 Canvas 轉換為 PNG 並觸發瀏覽器下載
 */
export function downloadCanvasAsPng(canvas, filename) {
  return new Promise((resolve) => {
    const safeName = filename || `b50-${Date.now()}.png`;
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (!blob) {
          resolve(false);
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = safeName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        resolve(true);
      }, 'image/png');
    } else {
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      resolve(true);
    }
  });
}
