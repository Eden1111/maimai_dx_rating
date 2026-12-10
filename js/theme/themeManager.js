/**
 * 全站多世代視覺主題管理器（獨立於 js/core/，不影響任何計分、API 與成績儲存邏輯）
 * - 負責讀取／儲存目前選擇的世代主題（localStorage: dx_tool_theme_v1）
 * - 即時切換 <html data-theme="...">
 * - 掛載主題背景畫布層（.th-bg）、左下角世代主題切換膠囊（.th-switcher）與右下角 TOP ▲ 按鈕（.th-top-btn）
 */
import {
  DEFAULT_THEME_ID,
  getSiteThemeById,
  getSiteThemes,
} from './themeRegistry.js';

export const THEME_STORAGE_KEY = 'dx_tool_theme_v1';

let currentThemeId = DEFAULT_THEME_ID;
let switcherLabelEl = null;
let switcherDotEl = null;
let menuEl = null;
let toggleBtnEl = null;
let isMenuOpen = false;

function readSavedThemeId() {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return getSiteThemeById(saved)?.id || DEFAULT_THEME_ID;
  } catch {
    return DEFAULT_THEME_ID;
  }
}

function saveThemeId(id) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, id);
  } catch {
    // ignore storage errors
  }
}

export function getActiveThemeId() {
  return currentThemeId;
}

export function applySiteTheme(themeId, { persist = true } = {}) {
  const theme = getSiteThemeById(themeId);
  currentThemeId = theme.id;
  document.documentElement.dataset.theme = theme.id;
  if (persist) {
    saveThemeId(theme.id);
  }
  syncSwitcherUI();
  window.dispatchEvent(new CustomEvent('dx-theme:changed', { detail: { theme } }));
  return theme;
}

function mountBackdropLayer() {
  if (document.getElementById('dx-theme-bg')) return;
  const bg = document.createElement('div');
  bg.id = 'dx-theme-bg';
  bg.className = 'th-bg';
  bg.setAttribute('aria-hidden', 'true');
  bg.innerHTML = `
    <div class="th-bg-wrap">
      <div class="th-bg-pattern"></div>
      <div class="th-bg-corner th-bg-tl"></div>
      <div class="th-bg-corner th-bg-tr"></div>
      <div class="th-bg-corner th-bg-bl"></div>
      <div class="th-bg-corner th-bg-br"></div>
    </div>
  `;
  document.body.prepend(bg);
}

function setMenuOpen(open) {
  isMenuOpen = Boolean(open);
  if (menuEl) menuEl.hidden = !isMenuOpen;
  if (toggleBtnEl) toggleBtnEl.setAttribute('aria-expanded', String(isMenuOpen));
}

function syncSwitcherUI() {
  const active = getSiteThemeById(currentThemeId);
  if (switcherLabelEl) {
    switcherLabelEl.textContent = `主題：${active.name}`;
  }
  if (switcherDotEl) {
    switcherDotEl.style.background = `linear-gradient(135deg, ${active.swatches[0]}, ${active.swatches[2] || active.swatches[1]})`;
  }
  if (menuEl) {
    menuEl.querySelectorAll('[data-theme-option]').forEach((btn) => {
      const selected = btn.dataset.themeOption === active.id;
      btn.classList.toggle('is-selected', selected);
      btn.setAttribute('aria-checked', String(selected));
    });
  }
}

function mountThemeSwitcher() {
  if (document.getElementById('dx-theme-switcher')) return;

  const root = document.createElement('div');
  root.id = 'dx-theme-switcher';
  root.className = 'th-switcher';

  const menu = document.createElement('div');
  menu.className = 'th-switcher-menu';
  menu.setAttribute('role', 'radiogroup');
  menu.setAttribute('aria-label', '選擇 maimai 世代視覺主題');
  menu.hidden = true;

  const menuHeader = document.createElement('div');
  menuHeader.className = 'th-switcher-header';
  menuHeader.textContent = '切換世代視覺風格';
  menu.appendChild(menuHeader);

  getSiteThemes().forEach((theme) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'th-switcher-option';
    item.setAttribute('role', 'radio');
    item.dataset.themeOption = theme.id;

    const swatches = document.createElement('span');
    swatches.className = 'th-switcher-swatches';
    swatches.setAttribute('aria-hidden', 'true');
    theme.swatches.forEach((hex) => {
      const dot = document.createElement('span');
      dot.className = 'th-swatch-dot';
      dot.style.backgroundColor = hex;
      swatches.appendChild(dot);
    });

    const textCol = document.createElement('span');
    textCol.className = 'th-switcher-text';
    const titleRow = document.createElement('span');
    titleRow.className = 'th-switcher-title';
    titleRow.textContent = theme.name;
    if (theme.badge) {
      const badge = document.createElement('span');
      badge.className = 'th-switcher-badge';
      badge.textContent = theme.badge;
      titleRow.appendChild(badge);
    }
    const sub = document.createElement('span');
    sub.className = 'th-switcher-sub';
    sub.textContent = theme.subtitle;
    textCol.append(titleRow, sub);

    item.append(swatches, textCol);
    item.addEventListener('click', () => {
      applySiteTheme(theme.id);
      setMenuOpen(false);
    });
    menu.appendChild(item);
  });

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'th-switcher-trigger';
  btn.setAttribute('aria-haspopup', 'true');
  btn.setAttribute('aria-expanded', 'false');
  btn.title = '切換不同 maimai 世代視覺風格';

  const dot = document.createElement('span');
  dot.className = 'th-trigger-dot';
  dot.setAttribute('aria-hidden', 'true');

  const label = document.createElement('span');
  label.className = 'th-trigger-label';

  const caret = document.createElement('span');
  caret.className = 'th-trigger-caret';
  caret.setAttribute('aria-hidden', 'true');
  caret.textContent = '▴';

  btn.append(dot, label, caret);
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    setMenuOpen(!isMenuOpen);
  });

  document.addEventListener('click', (e) => {
    if (isMenuOpen && !root.contains(e.target)) {
      setMenuOpen(false);
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isMenuOpen) {
      setMenuOpen(false);
      btn.focus();
    }
  });

  root.append(menu, btn);
  document.body.appendChild(root);

  switcherLabelEl = label;
  switcherDotEl = dot;
  menuEl = menu;
  toggleBtnEl = btn;
  syncSwitcherUI();
}

function mountBackToTopButton() {
  if (document.getElementById('dx-back-to-top')) return;
  const topBtn = document.createElement('button');
  topBtn.id = 'dx-back-to-top';
  topBtn.type = 'button';
  topBtn.className = 'th-top-btn';
  topBtn.setAttribute('aria-label', '回到頁面頂端');
  topBtn.title = '回到頂端';
  topBtn.innerHTML = '<span class="th-top-btn-fallback">TOP ▲</span>';

  topBtn.addEventListener('click', () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  });

  const syncScrollState = () => {
    topBtn.classList.toggle('is-visible', window.scrollY > 220);
  };
  window.addEventListener('scroll', syncScrollState, { passive: true });
  syncScrollState();

  document.body.appendChild(topBtn);
}

function initThemeSystem() {
  const initialId = readSavedThemeId();
  applySiteTheme(initialId, { persist: false });
  mountBackdropLayer();
  mountThemeSwitcher();
  mountBackToTopButton();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initThemeSystem);
} else {
  initThemeSystem();
}
