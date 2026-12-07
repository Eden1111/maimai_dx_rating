/**
 * 簡易跨模組事件匯流排（EventBus）
 * 供各模組與核心系統在低耦合情況下傳遞事件（例如路由切換、資料匯入完成等）。
 */
export class EventBus {
  constructor() {
    /** @type {Map<string, Set<Function>>} */
    this._listeners = new Map();
  }

  /**
   * 訂閱事件
   * @param {string} eventName - 事件名稱（建議格式：'domain:action'）
   * @param {(payload?: any) => void} handler - 事件回呼函式
   * @returns {() => void} 取消訂閱函式
   */
  on(eventName, handler) {
    if (typeof eventName !== 'string' || !eventName.trim()) {
      throw new TypeError('EventBus.on: eventName 必須為非空字串');
    }
    if (typeof handler !== 'function') {
      throw new TypeError('EventBus.on: handler 必須為函式');
    }

    if (!this._listeners.has(eventName)) {
      this._listeners.set(eventName, new Set());
    }
    this._listeners.get(eventName).add(handler);

    return () => this.off(eventName, handler);
  }

  /**
   * 僅訂閱一次事件，觸發後自動移除
   * @param {string} eventName
   * @param {(payload?: any) => void} handler
   * @returns {() => void}
   */
  once(eventName, handler) {
    const wrapper = (payload) => {
      this.off(eventName, wrapper);
      handler(payload);
    };
    return this.on(eventName, wrapper);
  }

  /**
   * 取消訂閱事件
   * @param {string} eventName
   * @param {(payload?: any) => void} handler
   */
  off(eventName, handler) {
    const handlers = this._listeners.get(eventName);
    if (!handlers) return;
    handlers.delete(handler);
    if (handlers.size === 0) {
      this._listeners.delete(eventName);
    }
  }

  /**
   * 發布事件
   * @param {string} eventName
   * @param {any} [payload]
   */
  emit(eventName, payload) {
    const handlers = this._listeners.get(eventName);
    if (!handlers || handlers.size === 0) return;

    // 複製一份陣列避免回呼內取消訂閱影響迴圈迭代
    [...handlers].forEach((handler) => {
      try {
        handler(payload);
      } catch (error) {
        console.error(`[EventBus] 事件 "${eventName}" 處理發生錯誤:`, error);
      }
    });
  }

  /**
   * 清除指定事件或所有事件的監聽器
   * @param {string} [eventName]
   */
  clear(eventName) {
    if (eventName) {
      this._listeners.delete(eventName);
    } else {
      this._listeners.clear();
    }
  }
}

export const eventBus = new EventBus();
