import { eventBus } from '../core/eventBus.js';

const SETTINGS_STORAGE_KEY = 'dx_tool_settings_v1';
const GEOIP_API_URL = 'https://api.country.is/';
const GEOIP_TIMEOUT_MS = 2500;

const DEFAULT_SETTINGS = Object.freeze({
  region: 'intl', // 預設國際版；僅在首次自動偵測確認 IP 為 JP 時切為 'jp'
  regionSource: 'default', // 'default' | 'auto-ip' | 'manual'
  detectedCountry: '',
  currentVersionOverride: '', // 空字串代表自動偵測該區域最新收錄版本
  b15VersionScope: 'current-and-prev', // 'current-and-prev'（當前＋上一個版本）| 'current-only'（僅當前版本）
  apBonusEnabled: true, // AP / AP+ 額外 +1 Rating，預設開啟
  pageSize: 20, // 曲庫查詢每頁歌曲數（範圍 5~100）
});

function clampPageSize(value) {
  const num = Number.parseInt(value, 10);
  if (Number.isNaN(num)) return DEFAULT_SETTINGS.pageSize;
  return Math.min(100, Math.max(5, num));
}

export class SettingsStore {
  constructor(bus = eventBus) {
    this._eventBus = bus;
    this._state = this._load();
    this._geoDetectionStarted = false;
  }

  _load() {
    try {
      const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
      if (!raw) return { ...DEFAULT_SETTINGS };
      const parsed = JSON.parse(raw);
      return {
        region: parsed.region === 'jp' ? 'jp' : 'intl',
        regionSource: ['default', 'auto-ip', 'manual'].includes(parsed.regionSource)
          ? parsed.regionSource
          : 'default',
        detectedCountry: typeof parsed.detectedCountry === 'string' ? parsed.detectedCountry : '',
        currentVersionOverride:
          typeof parsed.currentVersionOverride === 'string' ? parsed.currentVersionOverride : '',
        b15VersionScope:
          parsed.b15VersionScope === 'current-only' ? 'current-only' : 'current-and-prev',
        apBonusEnabled:
          typeof parsed.apBonusEnabled === 'boolean'
            ? parsed.apBonusEnabled
            : DEFAULT_SETTINGS.apBonusEnabled,
        pageSize: clampPageSize(parsed.pageSize),
      };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  }

  _save() {
    try {
      window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(this._state));
    } catch (error) {
      console.warn('[SettingsStore] 無法寫入 localStorage，暫存於記憶體:', error);
    }
  }

  getAll() {
    return { ...this._state };
  }

  setRegion(region) {
    const normalized = region === 'jp' ? 'jp' : 'intl';
    const changed = this._state.region !== normalized || this._state.regionSource !== 'manual';
    this._state.region = normalized;
    this._state.regionSource = 'manual';
    // 切換區域時若使用者未刻意鎖定版本，重設為自動偵測該區域最新版
    this._state.currentVersionOverride = '';
    this._save();
    if (changed) {
      this._eventBus.emit('settings:changed', { key: 'region', settings: this.getAll() });
    }
  }

  setCurrentVersionOverride(versionName) {
    const next = typeof versionName === 'string' ? versionName.trim() : '';
    if (this._state.currentVersionOverride === next) return;
    this._state.currentVersionOverride = next;
    this._save();
    this._eventBus.emit('settings:changed', {
      key: 'currentVersionOverride',
      settings: this.getAll(),
    });
  }

  setB15VersionScope(scope) {
    const next = scope === 'current-only' ? 'current-only' : 'current-and-prev';
    if (this._state.b15VersionScope === next) return;
    this._state.b15VersionScope = next;
    this._save();
    this._eventBus.emit('settings:changed', {
      key: 'b15VersionScope',
      settings: this.getAll(),
    });
  }

  setApBonusEnabled(enabled) {
    const next = Boolean(enabled);
    if (this._state.apBonusEnabled === next) return;
    this._state.apBonusEnabled = next;
    this._save();
    this._eventBus.emit('settings:changed', { key: 'apBonusEnabled', settings: this.getAll() });
  }

  setPageSize(size) {
    const next = clampPageSize(size);
    if (this._state.pageSize === next) return;
    this._state.pageSize = next;
    this._save();
    this._eventBus.emit('settings:changed', { key: 'pageSize', settings: this.getAll() });
  }

  /**
   * 首次載入時依 IP 判斷預設區域：
   * 只有確認 IP 所在國家為日本（JP）才預設 jp，其餘國家或離線／失敗皆維持 intl。
   * 若使用者已手動切換過區域，絕不覆蓋。
   */
  async detectInitialRegionByIp() {
    if (this._geoDetectionStarted || this._state.regionSource !== 'default') {
      return this._state.region;
    }
    this._geoDetectionStarted = true;

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), GEOIP_TIMEOUT_MS);

    try {
      const response = await fetch(GEOIP_API_URL, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        return this._state.region;
      }
      const data = await response.json();
      const country = typeof data?.country === 'string' ? data.country.toUpperCase() : '';

      // 等待期間使用者若已手動操作，直接放棄自動覆寫
      if (this._state.regionSource !== 'default') {
        return this._state.region;
      }

      const detectedRegion = country === 'JP' ? 'jp' : 'intl';
      const regionChanged = this._state.region !== detectedRegion;

      this._state.region = detectedRegion;
      this._state.regionSource = 'auto-ip';
      this._state.detectedCountry = country;
      this._save();

      if (regionChanged) {
        this._eventBus.emit('settings:changed', {
          key: 'region',
          autoDetected: true,
          settings: this.getAll(),
        });
      }
      return this._state.region;
    } catch {
      // 離線、超時或網路受阻時安全維持預設 intl
      return this._state.region;
    } finally {
      window.clearTimeout(timer);
    }
  }
}

export const settingsStore = new SettingsStore(eventBus);
