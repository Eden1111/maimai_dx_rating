import { eventBus } from '../core/eventBus.js';

export const FAVORITES_STORAGE_KEY = 'dx_tool_favorites_v1';

/**
 * 我的最愛儲存服務（支援「整首歌曲」與「單張譜面」雙層收藏，持久化於 localStorage）
 */
export class FavoritesStore {
  constructor(bus = eventBus) {
    this._eventBus = bus;
    const loaded = this._load();
    /** @type {Set<string>} */
    this._songs = new Set(loaded.songs);
    /** @type {Set<string>} */
    this._sheets = new Set(loaded.sheets);
  }

  _load() {
    try {
      const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (!raw) return { songs: [], sheets: [] };
      const parsed = JSON.parse(raw);
      return {
        songs: Array.isArray(parsed?.songs) ? parsed.songs.filter((s) => typeof s === 'string') : [],
        sheets: Array.isArray(parsed?.sheets) ? parsed.sheets.filter((s) => typeof s === 'string') : [],
      };
    } catch {
      return { songs: [], sheets: [] };
    }
  }

  _save() {
    try {
      window.localStorage.setItem(
        FAVORITES_STORAGE_KEY,
        JSON.stringify({
          schemaVersion: '1.0.0',
          songs: [...this._songs],
          sheets: [...this._sheets],
        })
      );
    } catch (error) {
      console.warn('[FavoritesStore] 無法寫入 localStorage:', error);
    }
  }

  _emit(target, id, active) {
    this._eventBus.emit('favorites:updated', {
      target,
      id,
      active,
      counts: this.getCounts(),
    });
  }

  isSongFavorite(songId) {
    return this._songs.has(String(songId));
  }

  isSheetFavorite(sheetKey) {
    return this._sheets.has(String(sheetKey));
  }

  toggleSong(songId) {
    const id = String(songId || '');
    if (!id) return false;
    const next = !this._songs.has(id);
    if (next) this._songs.add(id);
    else this._songs.delete(id);
    this._save();
    this._emit('song', id, next);
    return next;
  }

  toggleSheet(sheetKey) {
    const key = String(sheetKey || '');
    if (!key) return false;
    const next = !this._sheets.has(key);
    if (next) this._sheets.add(key);
    else this._sheets.delete(key);
    this._save();
    this._emit('sheet', key, next);
    return next;
  }

  getCounts() {
    return {
      songs: this._songs.size,
      sheets: this._sheets.size,
      total: this._songs.size + this._sheets.size,
    };
  }
}

export const favoritesStore = new FavoritesStore(eventBus);
