import { eventBus } from '../core/eventBus.js';
import { makeSheetKey } from './dxdataService.js';
import { normalizeForSearch, toTraditionalChinese } from '../utils/zhConverter.js';

export const LOCAL_SONG_META_URL = './data/song-meta.json';
export const DXRATING_TAGS_API_URL = 'https://miruku.dxrating.net/api/v1/tags';
export const CUSTOM_META_STORAGE_KEY = 'dx_tool_custom_meta_v1';
export const TAGS_CACHE_STORAGE_KEY = 'dx_tool_dxrating_tags_cache_v2';
const LEGACY_TAGS_CACHE_KEYS = ['dx_tool_dxrating_tags_cache_v1'];
const TAGS_CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 8000;

/**
 * 清理並以繁簡正規化鍵去重（避免「体力谱」與「體力譜」重複出現）
 * @param {string[]} list
 * @param {{ convertToTraditional?: boolean }} [options]
 */
function uniqueClean(list, { convertToTraditional = false } = {}) {
  const seen = new Set();
  const result = [];
  for (const raw of list || []) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) continue;
    const displayVal = convertToTraditional ? toTraditionalChinese(trimmed) : trimmed;
    const dedupKey = normalizeForSearch(displayVal);
    if (!dedupKey || seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    result.push(displayVal);
  }
  return result;
}

/**
 * 依據譜面 BPM 與按鍵物量分布推導基礎特徵標籤，確保全曲庫每張譜面都有基本可搜尋標籤
 */
export function deriveAutoChartTags(sheet) {
  if (!sheet) return [];
  const tags = [];

  if (sheet.isUtage) {
    tags.push('宴會場');
    if (sheet.utagePrefix) tags.push(`[${sheet.utagePrefix}]`);
  }

  if (typeof sheet.bpm === 'number' && Number.isFinite(sheet.bpm)) {
    if (sheet.bpm >= 210) tags.push('高速');
    else if (sheet.bpm <= 115) tags.push('低速');
  }

  const nc = sheet.noteCounts;
  if (nc && nc.total > 0) {
    if (nc.total >= 1000) tags.push('高物量');
    if (nc.slide / nc.total >= 0.16) tags.push('多星星');
    if (nc.hold / nc.total >= 0.12) tags.push('多長押');
    if (nc.touch / nc.total >= 0.12) tags.push('多觸控');
    if (nc.break >= 35) tags.push('多絕讚');
  }

  return uniqueClean(tags);
}

/**
 * 彈性解析 DXRating /api/v1/tags 回傳結構（支援 tagGroups / tags / tagSongs）
 * 回傳 Map<sheetKey, string[]>
 */
export function parseDxRatingTagsPayload(raw) {
  const sheetTagsMap = new Map();
  if (!raw || typeof raw !== 'object') return sheetTagsMap;

  const tagNameById = new Map();
  const rawTags = Array.isArray(raw.tags) ? raw.tags : [];
  for (const t of rawTags) {
    if (!t || t.id === undefined || t.id === null) continue;
    const loc = t.localized_name || t.localizedName || {};
    const name =
      loc['zh-TW'] ||
      loc['zh-Hant'] ||
      loc['zh-HK'] ||
      loc['zh-Hans'] ||
      loc['zh-CN'] ||
      loc.en ||
      t.name ||
      '';
    if (String(name).trim()) {
      tagNameById.set(String(t.id), toTraditionalChinese(String(name).trim()));
    }
  }

  const rawTagSongs = Array.isArray(raw.tagSongs)
    ? raw.tagSongs
    : Array.isArray(raw.tag_songs)
      ? raw.tag_songs
      : [];

  for (const row of rawTagSongs) {
    if (!row) continue;
    const songId = row.song_id || row.songId;
    const sheetType = row.sheet_type || row.sheetType || row.type;
    const difficulty = row.sheet_difficulty || row.sheetDifficulty || row.difficulty;
    const tagId = row.tag_id ?? row.tagId;
    const tagName = row.tagName || tagNameById.get(String(tagId));
    if (!songId || !sheetType || !difficulty || !tagName) continue;

    const key = makeSheetKey(songId, sheetType, difficulty);
    if (!sheetTagsMap.has(key)) sheetTagsMap.set(key, []);
    sheetTagsMap.get(key).push(tagName);
  }

  // 去重並統一轉為繁體
  for (const [key, list] of sheetTagsMap.entries()) {
    sheetTagsMap.set(key, uniqueClean(list, { convertToTraditional: true }));
  }
  return sheetTagsMap;
}

export class SongMetaService {
  constructor(bus = eventBus) {
    this._eventBus = bus;
    /** @type {Record<string, { aliases?: string[], chartTags?: Record<string, string[]> }>} */
    this._localSongs = {};
    /** @type {Map<string, string[]>} */
    this._remoteSheetTags = new Map();
    this._custom = this._loadCustom();
    this._localLoaded = false;
    this._remoteLoadAttempted = false;

    // OpenCC 完整詞庫載入完成後通知訂閱介面以完整繁體重繪
    if (this._eventBus) {
      this._eventBus.on('zhconverter:ready', () => {
        this._eventBus.emit('songmeta:updated', { source: 'opencc-ready' });
      });
    }
  }

  _loadCustom() {
    try {
      const raw = window.localStorage.getItem(CUSTOM_META_STORAGE_KEY);
      if (!raw) return { aliases: {}, chartTags: {} };
      const parsed = JSON.parse(raw);
      return {
        aliases: parsed?.aliases && typeof parsed.aliases === 'object' ? parsed.aliases : {},
        chartTags: parsed?.chartTags && typeof parsed.chartTags === 'object' ? parsed.chartTags : {},
      };
    } catch {
      return { aliases: {}, chartTags: {} };
    }
  }

  _saveCustom() {
    try {
      window.localStorage.setItem(
        CUSTOM_META_STORAGE_KEY,
        JSON.stringify({
          schemaVersion: '1.0.0',
          aliases: this._custom.aliases,
          chartTags: this._custom.chartTags,
        })
      );
    } catch (error) {
      console.warn('[SongMetaService] 無法儲存自訂別名／標籤:', error);
    }
  }

  /**
   * 載入本地內建別名與標籤（data/song-meta.json）並於背景嘗試同步 DXRating 社群標籤
   */
  async load() {
    if (!this._localLoaded) {
      this._localLoaded = true;
      try {
        const res = await fetch(LOCAL_SONG_META_URL, { headers: { Accept: 'application/json' } });
        if (res.ok) {
          const data = await res.json();
          if (data?.songs && typeof data.songs === 'object') {
            this._localSongs = data.songs;
            this._eventBus.emit('songmeta:updated', { source: 'local' });
          }
        }
      } catch (error) {
        console.warn('[SongMetaService] 讀取本地 song-meta.json 失敗:', error);
      }
    }

    if (!this._remoteLoadAttempted) {
      this._remoteLoadAttempted = true;
      this._loadRemoteTagsInBackground();
    }
  }

  async _loadRemoteTagsInBackground() {
    // 清除舊版快取（v1 未經繁體正規化）
    LEGACY_TAGS_CACHE_KEYS.forEach((oldKey) => {
      try {
        window.localStorage.removeItem(oldKey);
      } catch {
        // ignore
      }
    });

    // 1. 先嘗試讀取 24h localStorage 快取
    try {
      const rawCache = window.localStorage.getItem(TAGS_CACHE_STORAGE_KEY);
      if (rawCache) {
        const parsed = JSON.parse(rawCache);
        if (parsed && typeof parsed.savedAt === 'number' && Date.now() - parsed.savedAt < TAGS_CACHE_TTL_MS) {
          const entries = parsed.entries || [];
          this._remoteSheetTags = new Map(entries);
          if (this._remoteSheetTags.size > 0) {
            this._eventBus.emit('songmeta:updated', { source: 'remote-cache' });
          }
          return;
        }
      }
    } catch {
      // ignore cache errors
    }

    // 2. 嘗試抓取公開 DXRating 社群標籤 API（失敗時靜默降級為本地＋自動標籤）
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(DXRATING_TAGS_API_URL, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return;
      const raw = await res.json();
      const parsedMap = parseDxRatingTagsPayload(raw);
      if (parsedMap.size > 0) {
        this._remoteSheetTags = parsedMap;
        try {
          window.localStorage.setItem(
            TAGS_CACHE_STORAGE_KEY,
            JSON.stringify({ savedAt: Date.now(), entries: [...parsedMap.entries()] })
          );
        } catch {
          // 容量不足時僅留存於記憶體
        }
        this._eventBus.emit('songmeta:updated', { source: 'remote-api' });
      }
    } catch {
      // 離線或 API 不可用時維持本地內建＋自動特徵標籤
    } finally {
      window.clearTimeout(timer);
    }
  }

  _findLocalSongEntry(songOrId, fallbackTitle = '') {
    const id = typeof songOrId === 'string' ? songOrId : songOrId?.songId || '';
    const title = typeof songOrId === 'string' ? fallbackTitle : songOrId?.title || fallbackTitle;
    return this._localSongs[id] || (title ? this._localSongs[title] : null) || null;
  }

  getSongAliasesDetailed(song) {
    if (!song) return { builtin: [], api: [], custom: [], all: [] };
    const localEntry = this._findLocalSongEntry(song);
    const builtin = uniqueClean(localEntry?.aliases || [], { convertToTraditional: true });
    const api = uniqueClean(song.apiAliases || [], { convertToTraditional: true });
    const custom = uniqueClean(this._custom.aliases[song.songId] || []);
    const all = uniqueClean([...builtin, ...api, ...custom]);
    return { builtin, api, custom, all };
  }

  getAllAliasesForSong(song) {
    return this.getSongAliasesDetailed(song).all;
  }

  getSheetTagsDetailed(sheet) {
    if (!sheet) return { builtin: [], api: [], auto: [], custom: [], all: [] };
    const localEntry = this._findLocalSongEntry(sheet.songId, sheet.songTitle);
    const chartSubKey = `${String(sheet.type).toLowerCase()}::${String(sheet.difficulty).toLowerCase()}`;

    const builtin = uniqueClean(localEntry?.chartTags?.[chartSubKey] || [], {
      convertToTraditional: true,
    });
    const remoteByKey = this._remoteSheetTags.get(sheet.key) || [];
    const remoteByTitle =
      this._remoteSheetTags.get(makeSheetKey(sheet.songTitle, sheet.type, sheet.difficulty)) || [];
    const api = uniqueClean([...(sheet.apiTags || []), ...remoteByKey, ...remoteByTitle], {
      convertToTraditional: true,
    });
    const auto = deriveAutoChartTags(sheet);
    const custom = uniqueClean(this._custom.chartTags[sheet.key] || []);
    const all = uniqueClean([...builtin, ...api, ...auto, ...custom]);

    return { builtin, api, auto, custom, all };
  }

  getAllTagsForSheet(sheet) {
    return this.getSheetTagsDetailed(sheet).all;
  }

  addCustomAlias(songId, alias) {
    const id = String(songId || '').trim();
    const cleaned = String(alias || '').trim();
    if (!id || !cleaned) return false;
    const prev = Array.isArray(this._custom.aliases[id]) ? this._custom.aliases[id] : [];
    const next = uniqueClean([...prev, cleaned]);
    if (next.length === prev.length) return false;
    this._custom.aliases[id] = next;
    this._saveCustom();
    this._eventBus.emit('songmeta:updated', { source: 'custom-alias', songId: id });
    return true;
  }

  removeCustomAlias(songId, alias) {
    const id = String(songId || '').trim();
    const target = String(alias || '').trim().toLowerCase();
    const prev = Array.isArray(this._custom.aliases[id]) ? this._custom.aliases[id] : [];
    const next = prev.filter((item) => item.toLowerCase() !== target);
    if (next.length === prev.length) return false;
    if (next.length === 0) delete this._custom.aliases[id];
    else this._custom.aliases[id] = next;
    this._saveCustom();
    this._eventBus.emit('songmeta:updated', { source: 'custom-alias', songId: id });
    return true;
  }

  addCustomChartTag(sheetKey, tag) {
    const key = String(sheetKey || '').trim();
    const cleaned = String(tag || '').trim();
    if (!key || !cleaned) return false;
    const prev = Array.isArray(this._custom.chartTags[key]) ? this._custom.chartTags[key] : [];
    const next = uniqueClean([...prev, cleaned]);
    if (next.length === prev.length) return false;
    this._custom.chartTags[key] = next;
    this._saveCustom();
    this._eventBus.emit('songmeta:updated', { source: 'custom-tag', sheetKey: key });
    return true;
  }

  removeCustomChartTag(sheetKey, tag) {
    const key = String(sheetKey || '').trim();
    const target = String(tag || '').trim().toLowerCase();
    const prev = Array.isArray(this._custom.chartTags[key]) ? this._custom.chartTags[key] : [];
    const next = prev.filter((item) => item.toLowerCase() !== target);
    if (next.length === prev.length) return false;
    if (next.length === 0) delete this._custom.chartTags[key];
    else this._custom.chartTags[key] = next;
    this._saveCustom();
    this._eventBus.emit('songmeta:updated', { source: 'custom-tag', sheetKey: key });
    return true;
  }
}

export const songMetaService = new SongMetaService(eventBus);
