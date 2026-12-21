/**
 * 多世代視覺主題註冊表（Generation Theme Registry）
 *
 * 【未來擴充其他世代風格方式】
 * 1. 於 css/themes/<generation-id>.css 新增對應的 [data-theme="<generation-id>"] 樣式變數與背景圖騰
 * 2. 於 index.html 引入該 CSS 檔案（或於 css/theme-base.css 中 @import）
 * 3. 呼叫 registerSiteTheme({ id, name, subtitle, era, swatches }) 註冊即可自動出現在世代切換選單中
 */

export const DEFAULT_THEME_ID = 'circle';

/**
 * 依使用者設定的遊戲版本／區域對應自動主題：
 * - 日服（jp）   -> MAGiCAL
 * - 國際服（intl）-> CiRCLE
 * @param {string} region
 * @returns {'circle' | 'magical'}
 */
export function getThemeIdForRegion(region) {
  return region === 'jp' ? 'magical' : 'circle';
}

const BUILTIN_THEMES = [
  {
    id: 'circle',
    name: 'CiRCLE',
    subtitle: 'maimai DX CiRCLE（國際服）',
    era: 'CiRCLE',
    swatches: ['#55e5fd', '#ff97ef', '#f93eac', '#0b3871'],
    badge: '國際服',
  },
  {
    id: 'magical',
    name: 'MAGiCAL',
    subtitle: 'maimai DX MAGiCAL (日服）',
    era: 'MAGiCAL',
    swatches: ['#3aadee', '#45e7e9', '#41b48f', '#1e7342'],
    badge: '日服',
  },
];

/** @type {Map<string, object>} */
const _themeMap = new Map(BUILTIN_THEMES.map((t) => [t.id, Object.freeze({ ...t })]));

/**
 * 註冊新的世代主題（供日後擴充 BUDDiES / FESTiVAL / UNiVERSE / 新代版本使用）
 * @param {object} themeDef
 */
export function registerSiteTheme(themeDef) {
  if (!themeDef || typeof themeDef.id !== 'string' || !themeDef.id.trim()) {
    throw new Error('registerSiteTheme: 主題必須包含有效的 id');
  }
  const cleanId = themeDef.id.trim().toLowerCase();
  const record = Object.freeze({
    id: cleanId,
    name: String(themeDef.name || cleanId),
    subtitle: String(themeDef.subtitle || ''),
    era: String(themeDef.era || themeDef.name || cleanId),
    swatches: Array.isArray(themeDef.swatches) && themeDef.swatches.length > 0
      ? themeDef.swatches.slice(0, 4)
      : ['#55e5fd', '#ff97ef', '#f93eac', '#0b3871'],
    badge: String(themeDef.badge || ''),
  });
  _themeMap.set(cleanId, record);
  return record;
}

export function getSiteThemes() {
  return [..._themeMap.values()];
}

export function getSiteThemeById(id) {
  if (typeof id === 'string' && _themeMap.has(id.trim().toLowerCase())) {
    return _themeMap.get(id.trim().toLowerCase());
  }
  return _themeMap.get(DEFAULT_THEME_ID);
}
