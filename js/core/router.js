import { normalizeRoute } from './registry.js';

/**
 * 純前端 Hash 路由器（相容 GitHub Pages 靜態部署，不依賴伺服器 Rewrite）
 */
export class Router {
  /**
   * @param {object} options
   * @param {import('./registry.js').ModuleRegistry} options.registry
   * @param {import('./eventBus.js').EventBus} options.eventBus
   * @param {HTMLElement} options.outlet - 頁面內容掛載容器
   * @param {object} options.siteConfig
   */
  constructor({ registry, eventBus, outlet, siteConfig }) {
    this.registry = registry;
    this.eventBus = eventBus;
    this.outlet = outlet;
    this.siteConfig = siteConfig;

    this._currentModule = null;
    this._currentRoute = null;
    this._onHashChange = this._handleRouteChange.bind(this);
  }

  /**
   * 啟動路由監聽並渲染初始畫面
   */
  start() {
    window.addEventListener('hashchange', this._onHashChange);
    if (!window.location.hash) {
      window.location.replace(`#${this.siteConfig.defaultRoute || '/'}`);
    }
    this._handleRouteChange();
  }

  /**
   * 停止路由監聽並卸載當前模組
   */
  stop() {
    window.removeEventListener('hashchange', this._onHashChange);
    this._unmountCurrent();
  }

  /**
   * 以程式方式切換至指定路由
   * @param {string} route
   */
  navigate(route) {
    const target = normalizeRoute(route);
    const nextHash = `#${target}`;
    if (window.location.hash === nextHash) {
      this._handleRouteChange();
    } else {
      window.location.hash = nextHash;
    }
  }

  /**
   * 取得當前路由路徑
   * @returns {string}
   */
  getCurrentRoute() {
    return this._currentRoute || this._parseHash().route;
  }

  /**
   * 解析目前 URL Hash 為 route 與 query 參數
   */
  _parseHash() {
    const rawHash = window.location.hash || `#${this.siteConfig.defaultRoute || '/'}`;
    const withoutHash = rawHash.replace(/^#/, '');
    const [pathPart, queryPart = ''] = withoutHash.split('?');
    const route = normalizeRoute(pathPart || this.siteConfig.defaultRoute || '/');
    const query = Object.fromEntries(new URLSearchParams(queryPart));
    return { route, query };
  }

  _unmountCurrent() {
    if (this._currentModule && typeof this._currentModule.unmount === 'function') {
      try {
        this._currentModule.unmount();
      } catch (error) {
        console.error(`[Router] 卸載模組 "${this._currentModule.id}" 發生錯誤:`, error);
      }
    }
    this._currentModule = null;
  }

  _handleRouteChange() {
    const { route, query } = this._parseHash();
    const matchedModule = this.registry.getByRoute(route);

    this._unmountCurrent();
    this.outlet.innerHTML = '';
    this._currentRoute = route;

    if (!matchedModule) {
      this._renderNotFound(route);
      document.title = `找不到頁面 | ${this.siteConfig.pageTitle}`;
      this.eventBus.emit('route:changed', { route, module: null, notFound: true });
      return;
    }

    if (matchedModule.status === 'reserved') {
      this._renderReservedNotice(matchedModule);
      document.title = `${matchedModule.title}（預留中） | ${this.siteConfig.pageTitle}`;
      this.eventBus.emit('route:changed', { route, module: matchedModule, reserved: true });
      return;
    }

    const context = {
      router: this,
      registry: this.registry,
      eventBus: this.eventBus,
      siteConfig: this.siteConfig,
      route,
      query,
      moduleMeta: matchedModule,
    };

    try {
      matchedModule.mount(this.outlet, context);
      this._currentModule = matchedModule;
      document.title =
        matchedModule.route === '/'
          ? this.siteConfig.pageTitle
          : `${matchedModule.title} | ${this.siteConfig.pageTitle}`;
    } catch (error) {
      console.error(`[Router] 掛載模組 "${matchedModule.id}" 發生錯誤:`, error);
      this._renderError(matchedModule, error);
    }

    // 切頁後捲回頂端以確保各種裝置閱讀順暢
    window.scrollTo({ top: 0, behavior: 'auto' });

    this.eventBus.emit('route:changed', {
      route,
      module: matchedModule,
      query,
    });
  }

  _renderNotFound(route) {
    const section = document.createElement('section');
    section.className = 'wf-section wf-status-box';
    section.innerHTML = `
      <span class="wf-tag">404 佔位頁</span>
      <h1>找不到對應的功能頁面</h1>
      <p>目前存取的路由 <code>#${this._escapeHtml(route)}</code> 尚未在模組註冊表中定義。</p>
      <div class="wf-actions">
        <a class="wf-button" href="#/">返回首頁總覽</a>
      </div>
    `;
    this.outlet.appendChild(section);
  }

  _renderReservedNotice(mod) {
    const section = document.createElement('section');
    section.className = 'wf-section wf-status-box wf-dashed';
    section.innerHTML = `
      <span class="wf-tag">${this._escapeHtml(mod.category)}</span>
      <h1>${this._escapeHtml(mod.title)}（尚未啟用）</h1>
      <p>此分頁屬於預留擴充插槽（<code>${this._escapeHtml(mod.id)}</code>），目前尚未正式加入導覽列。</p>
      <p>日後完成實作後，於對應模組將 <code>status</code> 改為 <code>'active'</code> 且 <code>showInNav: true</code> 即可正式啟用。</p>
      <div class="wf-actions">
        <a class="wf-button" href="#/">返回首頁總覽</a>
      </div>
    `;
    this.outlet.appendChild(section);
  }

  _renderError(mod, error) {
    const section = document.createElement('section');
    section.className = 'wf-section wf-status-box';
    section.innerHTML = `
      <span class="wf-tag">模組載入錯誤</span>
      <h1>無法渲染模組：${this._escapeHtml(mod.title)}</h1>
      <p>${this._escapeHtml(error?.message || '未知錯誤')}</p>
      <div class="wf-actions">
        <a class="wf-button" href="#/">返回首頁總覽</a>
      </div>
    `;
    this.outlet.appendChild(section);
  }

  _escapeHtml(text) {
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
}
