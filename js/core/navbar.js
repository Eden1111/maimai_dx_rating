/**
 * 頂部水平導覽列元件
 * - 依據模組註冊表（ModuleRegistry）動態生成導覽項目
 * - 自動過濾尚未實作（reserved）或 showInNav: false 的模組
 * - 支援手機／平板／電腦響應式折疊選單
 */
export class Navbar {
  /**
   * @param {object} options
   * @param {HTMLElement} options.container
   * @param {import('./registry.js').ModuleRegistry} options.registry
   * @param {import('./eventBus.js').EventBus} options.eventBus
   * @param {object} options.siteConfig
   */
  constructor({ container, registry, eventBus, siteConfig }) {
    this.container = container;
    this.registry = registry;
    this.eventBus = eventBus;
    this.siteConfig = siteConfig;

    this._menuOpen = false;
    this._activeRoute = '/';
    this._unsubscribers = [];
  }

  init() {
    this.render();

    this._unsubscribers.push(
      this.eventBus.on('route:changed', ({ route }) => {
        this._activeRoute = route;
        this._setMenuOpen(false);
        this._syncActiveState();
      }),
      this.eventBus.on('registry:updated', () => {
        this.render();
        this._syncActiveState();
      })
    );
  }

  destroy() {
    this._unsubscribers.forEach((unsub) => unsub());
    this._unsubscribers = [];
    this.container.innerHTML = '';
  }

  render() {
    const navModules = this.registry.getNavModules();

    this.container.innerHTML = '';

    const inner = document.createElement('div');
    inner.className = 'wf-navbar-inner';

    // 網站標題入口（[TODO: 自訂修改處] 文字來源於 js/config/siteConfig.js）
    const brandLink = document.createElement('a');
    brandLink.className = 'wf-brand';
    brandLink.href = '#/';
    brandLink.textContent = this.siteConfig.siteTitle;

    // 行動端選單切換按鈕
    const toggleBtn = document.createElement('button');
    toggleBtn.type = 'button';
    toggleBtn.className = 'wf-nav-toggle';
    toggleBtn.setAttribute('aria-expanded', String(this._menuOpen));
    toggleBtn.setAttribute('aria-controls', 'primary-nav-list');
    toggleBtn.setAttribute('aria-label', '切換導覽選單');
    toggleBtn.textContent = '選單';
    toggleBtn.addEventListener('click', () => {
      this._setMenuOpen(!this._menuOpen);
    });

    // 主導覽連結清單（完全由模組註冊表動態產生）
    const nav = document.createElement('nav');
    nav.className = 'wf-nav';
    nav.setAttribute('aria-label', '主要功能導覽');

    const ul = document.createElement('ul');
    ul.id = 'primary-nav-list';
    ul.className = 'wf-nav-list';

    navModules.forEach((mod) => {
      const li = document.createElement('li');
      li.className = 'wf-nav-item';

      const link = document.createElement('a');
      link.className = 'wf-nav-link';
      link.href = `#${mod.route}`;
      link.dataset.route = mod.route;
      link.textContent = mod.title;

      li.appendChild(link);
      ul.appendChild(li);
    });

    nav.appendChild(ul);
    inner.appendChild(brandLink);
    inner.appendChild(toggleBtn);
    inner.appendChild(nav);
    this.container.appendChild(inner);

    this._toggleBtn = toggleBtn;
    this._navEl = nav;
    this._syncMenuClass();
    this._syncActiveState();
  }

  _setMenuOpen(isOpen) {
    this._menuOpen = Boolean(isOpen);
    this._syncMenuClass();
  }

  _syncMenuClass() {
    if (!this._toggleBtn || !this._navEl) return;
    this._toggleBtn.setAttribute('aria-expanded', String(this._menuOpen));
    this._toggleBtn.textContent = this._menuOpen ? '關閉' : '選單';
    this._navEl.classList.toggle('is-open', this._menuOpen);
  }

  _syncActiveState() {
    const links = this.container.querySelectorAll('.wf-nav-link');
    links.forEach((link) => {
      const isActive = link.dataset.route === this._activeRoute;
      link.classList.toggle('is-active', isActive);
      if (isActive) {
        link.setAttribute('aria-current', 'page');
      } else {
        link.removeAttribute('aria-current');
      }
    });
  }
}
