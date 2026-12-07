import { SITE_CONFIG } from '../../js/config/siteConfig.js';
import { normalizeForSearch } from '../../js/utils/zhConverter.js';

const LINKS_DATA_URL = './data/useful-links.json';

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

let cachedLinksPayload = null;

async function loadUsefulLinks() {
  if (cachedLinksPayload) return cachedLinksPayload;
  const res = await fetch(LINKS_DATA_URL, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`無法載入實用連結資料（HTTP ${res.status}）`);
  }
  const data = await res.json();
  if (!Array.isArray(data?.links)) {
    throw new Error('data/useful-links.json 格式無效');
  }
  cachedLinksPayload = data;
  return cachedLinksPayload;
}

/**
 * 第三個擴充功能模組：實用連結（由原預留分頁 slot-3 正式啟用）
 * 集中整理官方網站、成績查詢頁、賽事特設頁與官方社群入口，支援分類篩選與關鍵字搜尋。
 */
export const slot3Module = {
  id: 'links',
  title: '實用連結',
  route: '/links',
  category: SITE_CONFIG.categories.LOOKUP,
  description: '整理 maimai DX 國際版／日版官網、成績查詢網站、KoP 官方賽事與社群專頁快速入口。',
  status: 'active',
  showInNav: true,
  order: 50,

  mount(container) {
    let isMounted = true;
    let payload = cachedLinksPayload;
    let activeCategory = '';
    let keyword = '';

    const pageEl = createEl('div', 'wf-page');

    // 1. 頁首區
    const header = createEl('header', 'wf-section wf-page-header');
    const headerTop = createEl('div', 'wf-page-header-top');
    headerTop.append(
      createEl('span', 'wf-tag', SITE_CONFIG.categories.LOOKUP),
      Object.assign(createEl('a', 'wf-link', '← 返回首頁'), { href: '#/' })
    );
    header.append(
      headerTop,
      createEl('h1', '', '實用連結'),
      createEl(
        'p',
        'wf-meta',
        '彙整 maimai DX 相關官方網站、成績入口、賽事與社群連結；日後可直接編輯 data/useful-links.json 擴充更多實用站點。'
      )
    );

    // 2. 分類與關鍵字篩選列
    const filterSection = createEl('section', 'wf-section wf-panel');
    const filterRow = createEl('div', 'wf-toolbar');
    const categoryBar = createEl('div', 'wf-inline-controls');

    const searchWrap = createEl('label', 'wf-inline-field');
    searchWrap.append(createEl('span', '', '搜尋：'));
    const searchInput = document.createElement('input');
    searchInput.type = 'search';
    searchInput.className = 'wf-input';
    searchInput.placeholder = '輸入網站名稱、介紹或網址...';
    searchWrap.append(searchInput);

    filterRow.append(categoryBar, searchWrap);
    const feedbackEl = createEl('p', 'wf-meta wf-feedback', '');
    filterSection.append(filterRow, feedbackEl);

    // 3. 連結卡片網格區
    const gridSection = createEl('section', 'wf-section');
    const linksGrid = createEl('div', 'wf-grid');
    gridSection.append(linksGrid);

    pageEl.append(header, filterSection, gridSection);
    container.appendChild(pageEl);

    function setFeedback(text) {
      feedbackEl.textContent = text;
    }

    function renderCategoryButtons() {
      if (!payload) return;
      const categories = [...new Set(payload.links.map((item) => item.category).filter(Boolean))];
      categoryBar.innerHTML = '';

      const allBtn = createEl(
        'button',
        `wf-button wf-button-sm${activeCategory === '' ? ' is-active-tab' : ''}`,
        `全部（${payload.links.length}）`
      );
      allBtn.type = 'button';
      allBtn.addEventListener('click', () => {
        activeCategory = '';
        renderCategoryButtons();
        renderLinks();
      });
      categoryBar.append(allBtn);

      categories.forEach((cat) => {
        const count = payload.links.filter((l) => l.category === cat).length;
        const btn = createEl(
          'button',
          `wf-button wf-button-sm${activeCategory === cat ? ' is-active-tab' : ''}`,
          `${cat}（${count}）`
        );
        btn.type = 'button';
        btn.addEventListener('click', () => {
          activeCategory = cat;
          renderCategoryButtons();
          renderLinks();
        });
        categoryBar.append(btn);
      });
    }

    function renderLinks() {
      if (!payload) {
        linksGrid.innerHTML = '';
        linksGrid.append(createEl('div', 'wf-placeholder-box', '載入實用連結中...'));
        return;
      }

      const normKw = normalizeForSearch(keyword);
      const filtered = payload.links.filter((item) => {
        if (activeCategory && item.category !== activeCategory) return false;
        if (!normKw) return true;
        const hay = normalizeForSearch(
          `${item.title} ${item.category} ${item.region} ${item.description} ${item.url}`
        );
        return hay.includes(normKw);
      });

      linksGrid.innerHTML = '';

      if (filtered.length === 0) {
        linksGrid.append(
          createEl('div', 'wf-placeholder-box wf-dashed', '找不到符合條件的連結，請調整關鍵字或分類。')
        );
        return;
      }

      const frag = document.createDocumentFragment();

      filtered.forEach((item) => {
        const card = createEl('article', 'wf-card');

        const metaRow = createEl('div', 'wf-card-meta');
        metaRow.append(createEl('span', 'wf-tag', item.category || '資源'));
        if (item.region) {
          metaRow.append(createEl('span', 'wf-meta', item.region));
        }

        const title = createEl('h2', 'wf-arcade-title', item.title);
        const desc = createEl('p', '', item.description);
        const urlLine = createEl('p', 'wf-meta');
        const urlCode = createEl('code', '', item.url);
        urlLine.append(urlCode);

        const actions = createEl('div', 'wf-card-actions');

        const visitLink = createEl('a', 'wf-button wf-button-sm', '前往網站 ↗');
        visitLink.href = item.url;
        visitLink.target = '_blank';
        visitLink.rel = 'noopener noreferrer';

        const copyBtn = createEl('button', 'wf-button wf-button-sm', '複製網址');
        copyBtn.type = 'button';
        copyBtn.addEventListener('click', async () => {
          try {
            await navigator.clipboard.writeText(item.url);
            setFeedback(`已複製網址：${item.url}`);
          } catch {
            setFeedback(`網址：${item.url}`);
          }
        });

        actions.append(visitLink, copyBtn);
        card.append(metaRow, title, desc, urlLine, actions);
        frag.append(card);
      });

      linksGrid.append(frag);
    }

    searchInput.addEventListener('input', () => {
      keyword = searchInput.value;
      renderLinks();
    });

    async function init() {
      try {
        payload = await loadUsefulLinks();
        if (!isMounted) return;
        renderCategoryButtons();
        renderLinks();
      } catch (error) {
        if (!isMounted) return;
        setFeedback(`載入失敗：${error.message}`);
      }
    }

    if (payload) {
      renderCategoryButtons();
      renderLinks();
    } else {
      init();
    }

    return () => {
      isMounted = false;
    };
  },

  unmount() {},
};
