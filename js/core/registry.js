/**
 * 模組註冊表（Module Registry）
 * 統一管理所有功能分頁與預留擴充模組的中繼資料、分類標籤、導覽列顯示狀態與生命週期。
 *
 * 標準模組定義契約（ModuleDefinition）：
 * {
 *   id: string,              // 唯一識別碼（例如 'songs'）
 *   title: string,           // 顯示名稱（導覽列與頁面標題）
 *   route: string,           // Hash 路由路徑（例如 '/songs'）
 *   category: string,        // 分類標籤（例如 '資料查詢'、'預留擴充'）
 *   description: string,     // 簡短說明（顯示於首頁卡片）
 *   status: 'active' | 'skeleton' | 'reserved',
 *                            // 'active'   : 已正式上線功能
 *                            // 'skeleton' : 階段一已建立線框骨架、可切換瀏覽
 *                            // 'reserved' : 空白預留分頁（不會出現在導覽列）
 *   showInNav: boolean,      // 是否顯示於頂部導覽列（reserved 狀態一律不顯示）
 *   order: number,           // 排序權重（數字越小越前面）
 *   mount(container, ctx),   // 進入頁面時呼叫，負責渲染內容
 *   unmount?(),              // 離開頁面時呼叫，負責清理事件與資源
 * }
 */

/**
 * 將路由正規化為以 '/' 開頭、且非根路徑時不含結尾 '/'
 * @param {string} route
 * @returns {string}
 */
export function normalizeRoute(route) {
  if (typeof route !== 'string' || !route.trim()) return '/';
  let cleaned = route.trim().replace(/^#/, '');
  if (!cleaned.startsWith('/')) {
    cleaned = `/${cleaned}`;
  }
  if (cleaned.length > 1 && cleaned.endsWith('/')) {
    cleaned = cleaned.slice(0, -1);
  }
  return cleaned;
}

export class ModuleRegistry {
  /**
   * @param {import('./eventBus.js').EventBus} [bus]
   */
  constructor(bus = null) {
    /** @type {Map<string, object>} */
    this._byId = new Map();
    /** @type {Map<string, object>} */
    this._byRoute = new Map();
    this._eventBus = bus;
  }

  /**
   * 註冊單一模組
   * @param {object} moduleDef
   */
  register(moduleDef) {
    if (!moduleDef || typeof moduleDef !== 'object') {
      throw new TypeError('ModuleRegistry.register: 模組定義必須為物件');
    }

    const { id, title, route, mount } = moduleDef;
    if (!id || typeof id !== 'string') {
      throw new Error('ModuleRegistry.register: 缺少有效的模組 id');
    }
    if (!title || typeof title !== 'string') {
      throw new Error(`ModuleRegistry.register(${id}): 缺少有效的模組 title`);
    }
    if (typeof mount !== 'function') {
      throw new Error(`ModuleRegistry.register(${id}): 缺少 mount(container, ctx) 函式`);
    }

    const normalizedRoute = normalizeRoute(route);
    if (this._byId.has(id)) {
      throw new Error(`ModuleRegistry.register: 重複的模組 id "${id}"`);
    }
    if (this._byRoute.has(normalizedRoute)) {
      throw new Error(`ModuleRegistry.register: 重複的路由 "${normalizedRoute}"`);
    }

    const record = Object.freeze({
      id,
      title,
      route: normalizedRoute,
      category: moduleDef.category || '未分類',
      description: moduleDef.description || '',
      status: moduleDef.status || 'skeleton',
      showInNav: Boolean(moduleDef.showInNav),
      order: typeof moduleDef.order === 'number' ? moduleDef.order : 999,
      mount,
      unmount: typeof moduleDef.unmount === 'function' ? moduleDef.unmount : () => {},
    });

    this._byId.set(record.id, record);
    this._byRoute.set(record.route, record);

    if (this._eventBus) {
      this._eventBus.emit('registry:updated', { action: 'register', module: record });
    }

    return record;
  }

  /**
   * 批次註冊多個模組
   * @param {object[]} moduleDefs
   */
  registerMany(moduleDefs) {
    moduleDefs.forEach((def) => this.register(def));
  }

  /**
   * 依路由取得模組
   * @param {string} route
   */
  getByRoute(route) {
    return this._byRoute.get(normalizeRoute(route)) || null;
  }

  /**
   * 依 id 取得模組
   * @param {string} id
   */
  getById(id) {
    return this._byId.get(id) || null;
  }

  /**
   * 取得所有已註冊模組（依 order 排序）
   */
  getAll() {
    return [...this._byId.values()].sort((a, b) => a.order - b.order);
  }

  /**
   * 取得應顯示於頂部導覽列的模組：
   * 尚未實作（status === 'reserved'）的模組一律不出現在導覽列；
   * 日後正式加入並設定 showInNav: true 後會自動顯示。
   */
  getNavModules() {
    return this.getAll().filter((mod) => mod.status !== 'reserved' && mod.showInNav);
  }

  /**
   * 取得已啟用／已建立骨架且可進入的功能模組（不含首頁與預留槽位）
   */
  getFeatureModules() {
    return this.getAll().filter((mod) => mod.status !== 'reserved' && mod.route !== '/');
  }

  /**
   * 取得尚未啟用的空白預留擴充插槽模組
   */
  getReservedModules() {
    return this.getAll().filter((mod) => mod.status === 'reserved');
  }

  /**
   * 取得目前所有不重複的分類標籤清單
   */
  getCategories() {
    return [...new Set(this.getAll().map((mod) => mod.category))];
  }

  /**
   * 依分類標籤篩選模組
   * @param {string} category
   */
  getByCategory(category) {
    return this.getAll().filter((mod) => mod.category === category);
  }
}
