import { SITE_CONFIG } from '../../js/config/siteConfig.js';

/**
 * 首頁總覽模組（階段一：極簡線框）
 * 自動從模組註冊表讀取「已規劃功能模組」與「未來擴充插槽」並生成入口卡片。
 */
export const homeModule = {
  id: 'home',
  title: '首頁',
  route: '/',
  category: SITE_CONFIG.categories.OVERVIEW,
  description: '網站總覽入口，列出所有已註冊功能模組與未來擴充插槽。',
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
    stageTag.textContent = '階段二：純前端核心功能（極簡線框）';

    const h1 = document.createElement('h1');
    h1.textContent = siteConfig.siteTitle;

    const subtitle = document.createElement('p');
    subtitle.className = 'wf-lead';
    subtitle.textContent = siteConfig.siteSubtitle;

    const hint = document.createElement('p');
    hint.className = 'wf-meta';
    hint.textContent = '提示：網站主標題、副標題與頁尾文字皆集中於 js/config/siteConfig.js 方便統一修改。';

    hero.append(stageTag, h1, subtitle, hint);
    wrapper.appendChild(hero);

    // 2. 功能模組入口區（由註冊表自動生成）
    const featureSection = document.createElement('section');
    featureSection.className = 'wf-section';

    const featureHeading = document.createElement('h2');
    featureHeading.textContent = '功能模組總覽';

    const featureGrid = document.createElement('div');
    featureGrid.className = 'wf-grid';

    const featureModules = registry.getFeatureModules();
    featureModules.forEach((mod) => {
      const card = document.createElement('article');
      card.className = 'wf-card';

      const metaRow = document.createElement('div');
      metaRow.className = 'wf-card-meta';

      const categoryTag = document.createElement('span');
      categoryTag.className = 'wf-tag';
      categoryTag.textContent = mod.category;

      const routeCode = document.createElement('code');
      routeCode.className = 'wf-route-label';
      routeCode.textContent = `#${mod.route}`;

      metaRow.append(categoryTag, routeCode);

      const title = document.createElement('h3');
      title.textContent = mod.title;

      const desc = document.createElement('p');
      desc.textContent = mod.description;

      const footer = document.createElement('div');
      footer.className = 'wf-card-actions';

      const link = document.createElement('a');
      link.className = 'wf-button';
      link.href = `#${mod.route}`;
      link.textContent = '進入功能頁面';

      footer.appendChild(link);
      card.append(metaRow, title, desc, footer);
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
