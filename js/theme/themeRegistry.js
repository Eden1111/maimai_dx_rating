/**
 * 多世代視覺主題註冊表（Generation Theme Registry）
 *
 * 【未來擴充其他世代風格方式】
 * 1. 於 css/themes/<generation-id>.css 新增對應的 [data-theme="<generation-id>"] 樣式變數與背景圖騰
 * 2. 於 index.html 引入該 CSS 檔案（或於 css/theme-base.css 中 @import）
 * 3. 呼叫 registerSiteTheme({ id, name, subtitle, era, swatches }) 註冊即可自動出現在世代切換選單中
 */

export const DEFAULT_THEME_ID = 'circle';

const BUILTIN_THEMES = [
  {
    id: 'circle',
    name: 'CiRCLE',
    subtitle: '官方 maimai DX CiRCLE 粉紫星軌風格',
    era: 'CiRCLE',
    swatches: ['#55e5fd', '#ff97ef', '#f93eac', '#0b3871'],
    badge: '預設',
  },
  {
    id: 'magical',
    name: 'MAGiCAL',
    subtitle: '官方 maimai DX MAGiCAL 翡翠魔法王國風格',
    era: 'MAGiCAL',
    swatches: ['#3aadee', '#45e7e9', '#41b48f', '#f3497f'],
    badge: '日版新作',
  },
  {
    id: 'prism',
    name: 'PRiSM',
    subtitle: 'PRiSM 冰晶稜鏡水藍風格（多世代切換範例）',
    era: 'PRiSM',
    swatches: ['#5ce1ff', '#9b8cff', '#2563eb', '#162c5c'],
    badge: '世代風格',
  },
  {
    id: 'wireframe',
    name: '極簡線框',
    subtitle: '原版黑白灰中性工具箱外觀',
    era: 'Classic',
    swatches: ['#ffffff', '#f0f0f0', '#bdbdbd', '#1a1a1a'],
    badge: '原版',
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
