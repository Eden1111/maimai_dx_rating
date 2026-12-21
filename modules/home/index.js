import { SITE_CONFIG } from '../../js/config/siteConfig.js';

/**
 * 各功能模組對應的極簡線條圖示（inline SVG，自動繼承主題色、離線可用）
 */
const MODULE_ICONS = Object.freeze({
  songs:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
  rating:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>',
  'data-transfer':
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 3v12"/><path d="m21 11-4 4-4-4"/><path d="M7 21V9"/><path d="m3 13 4-4 4 4"/></svg>',
  analysis:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6" rx="1"/><rect x="12.5" y="8" width="3" height="10" rx="1"/><rect x="18" y="5" width="3" height="13" rx="1"/></svg>',
  'arcade-map':
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>',
  links:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>',
  default:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
});

function getModuleIconSvg(mod) {
  if (typeof mod?.iconSvg === 'string' && mod.iconSvg.trim()) {
    return mod.iconSvg;
  }
  return MODULE_ICONS[mod?.id] || MODULE_ICONS.default;
}

/**
 * 首頁總覽模組（階段一：極簡線框）
 * 自動從模組註冊表讀取「已規劃功能模組」與「未來擴充插槽」並生成入口卡片。
 */
export const homeModule = {
  id: 'home',
  title: '首頁',
  route: '/',
  category: SITE_CONFIG.categories.OVERVIEW,
  description: '網站總覽入口，列出所有已註冊功能模組',
  status: 'skeleton',
  showInNav: true,
  order: 0,

  mount(container, { registry, siteConfig }) {
    const wrapper = document.createElement('div');
    wrapper.className = 'wf-page';

    // 1. 頁首標題／副標題佔位區塊
    const hero = document.createElement('section');
    hero.className = 'wf-section wf-hero';

    const stageTag = document.createElement('span');
    stageTag.className = 'wf-tag';
    stageTag.textContent = '首頁';

    const h1 = document.createElement('h1');
    h1.textContent = siteConfig.siteTitle;

    hero.append(stageTag, h1);

    if (typeof siteConfig.siteSubtitle === 'string' && siteConfig.siteSubtitle.trim()) {
      const subtitle = document.createElement('p');
      subtitle.className = 'wf-lead';
      subtitle.textContent = siteConfig.siteSubtitle.trim();
      hero.append(subtitle);
    }

    wrapper.appendChild(hero);

    // 2. 功能模組入口區（由註冊表自動生成）
    const featureSection = document.createElement('section');
    featureSection.className = 'wf-section';

    const featureHeading = document.createElement('h2');
    featureHeading.textContent = '功能列表';

    const featureGrid = document.createElement('div');
    featureGrid.className = 'wf-grid wf-feature-grid';

    const featureModules = registry.getFeatureModules();
    featureModules.forEach((mod) => {
      const card = document.createElement('a');
      card.className = 'wf-card wf-feature-tile';
      card.href = `#${mod.route}`;
      card.setAttribute('aria-label', mod.title);

      const iconWrap = document.createElement('span');
      iconWrap.className = 'wf-feature-tile-icon';
      iconWrap.setAttribute('aria-hidden', 'true');
      iconWrap.innerHTML = getModuleIconSvg(mod);

      const title = document.createElement('span');
      title.className = 'wf-feature-tile-title';
      title.textContent = mod.title;

      card.append(iconWrap, title);
      featureGrid.appendChild(card);
    });

    featureSection.append(featureHeading, featureGrid);
    wrapper.appendChild(featureSection);

    // 3. 未來擴充插槽區（由註冊表中 reserved 模組自動生成）
    const reservedModules = registry.getReservedModules();
    if (reservedModules.length > 0) {
      const slotSection = document.createElement('section');
      slotSection.className = 'wf-section';

      const slotHeading = document.createElement('h2');
      slotHeading.textContent = '未來擴充插槽（預留分頁）';

      const slotNote = document.createElement('p');
      slotNote.className = 'wf-meta';
      slotNote.textContent =
        '以下預留模組預設為未啟用（status: "reserved"），不會出現在頂部導覽列；待日後實作並改為啟用後將自動納入導覽列與上方功能總覽。';

      const slotGrid = document.createElement('div');
      slotGrid.className = 'wf-grid';

      reservedModules.forEach((mod) => {
        const card = document.createElement('article');
        card.className = 'wf-card wf-dashed wf-card-reserved';

        const metaRow = document.createElement('div');
        metaRow.className = 'wf-card-meta';

        const categoryTag = document.createElement('span');
        categoryTag.className = 'wf-tag';
        categoryTag.textContent = mod.category;

        const statusText = document.createElement('span');
        statusText.className = 'wf-meta';
        statusText.textContent = '未啟用（隱藏於導覽列）';

        metaRow.append(categoryTag, statusText);

        const title = document.createElement('h3');
        title.textContent = mod.title;

        const desc = document.createElement('p');
        desc.textContent = mod.description;

        const pathHint = document.createElement('p');
        pathHint.className = 'wf-meta';
        pathHint.textContent = `模組目錄：modules/${mod.id}/index.js`;

        card.append(metaRow, title, desc, pathHint);
        slotGrid.appendChild(card);
      });

      slotSection.append(slotHeading, slotNote, slotGrid);
      wrapper.appendChild(slotSection);
    }

    container.appendChild(wrapper);
  },

  unmount() {},
};
