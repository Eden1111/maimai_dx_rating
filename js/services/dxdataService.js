import { eventBus } from '../core/eventBus.js';

export const DXDATA_API_URL = 'https://miruku.dxrating.net/api/v1/dxdata';
export const FALLBACK_DATA_URL = './data/songs-fallback.json';
export const INTL_OVERRIDES_URL = './data/intl-version-overrides.json';
export const CACHE_STORAGE_KEY = 'dx_tool_dxdata_cache_v5';
const LEGACY_CACHE_KEYS = [
  'dx_tool_dxdata_cache_v1',
  'dx_tool_dxdata_cache_v2',
  'dx_tool_dxdata_cache_v3',
  'dx_tool_dxdata_cache_v4',
];
export const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 小時
const FETCH_TIMEOUT_MS = 12000;

// 內建國際服版本差異預設表（與 data/intl-version-overrides.json 同步，離線／測試環境亦可直接使用）
const DEFAULT_INTL_OVERRIDES = {
  intlMajorCurrentVersion: 'CiRCLE PLUS',
  intlExcludedUnreleasedVersions: ['MAGiCAL'],
  intlSongVersionOverrides: {
    '魔法仕掛けのファンタジア': 'CiRCLE PLUS',
  },
};

let activeIntlOverrides = {
  intlMajorCurrentVersion: DEFAULT_INTL_OVERRIDES.intlMajorCurrentVersion,
  intlExcludedUnreleasedVersions: [...DEFAULT_INTL_OVERRIDES.intlExcludedUnreleasedVersions],
  intlSongVersionOverrides: { ...DEFAULT_INTL_OVERRIDES.intlSongVersionOverrides },
};

export function setIntlVersionOverrides(overrides) {
  if (!overrides || typeof overrides !== 'object') return;
  activeIntlOverrides = {
    intlMajorCurrentVersion:
      typeof overrides.intlMajorCurrentVersion === 'string'
        ? overrides.intlMajorCurrentVersion.trim()
        : DEFAULT_INTL_OVERRIDES.intlMajorCurrentVersion,
    intlExcludedUnreleasedVersions: Array.isArray(overrides.intlExcludedUnreleasedVersions)
      ? overrides.intlExcludedUnreleasedVersions.map((v) => String(v || '').trim()).filter(Boolean)
      : [...DEFAULT_INTL_OVERRIDES.intlExcludedUnreleasedVersions],
    intlSongVersionOverrides:
      overrides.intlSongVersionOverrides && typeof overrides.intlSongVersionOverrides === 'object'
        ? { ...DEFAULT_INTL_OVERRIDES.intlSongVersionOverrides, ...overrides.intlSongVersionOverrides }
        : { ...DEFAULT_INTL_OVERRIDES.intlSongVersionOverrides },
  };
}

export function getIntlVersionOverrides() {
  return activeIntlOverrides;
}

const STANDARD_DIFFICULTIES = new Set(['basic', 'advanced', 'expert', 'master', 'remaster']);

export function makeSheetKey(songId, type, difficulty) {
  return `${String(songId)}::${String(type).toLowerCase()}::${String(difficulty).toLowerCase()}`;
}

function parseLevelFallback(level) {
  if (typeof level === 'number' && Number.isFinite(level)) return level;
  if (typeof level !== 'string') return 0;
  const match = level.match(/(\d+)(\+?)/);
  if (!match) return 0;
  const base = Number.parseInt(match[1], 10);
  return match[2] === '+' ? base + 0.6 : base;
}

function normalizeSheetType(rawType, songCategory) {
  const lower = String(rawType || '').toLowerCase();
  if (lower.startsWith('utage') || songCategory === '宴会場') return 'utage';
  if (lower === 'dx') return 'dx';
  return 'std';
}

export function extractUtagePrefix(songTitle, sheet) {
  if (sheet && typeof sheet.utagePrefix === 'string' && sheet.utagePrefix.trim()) {
    return sheet.utagePrefix.trim();
  }
  const titleMatch = String(songTitle || '').match(/^[【\[]([^】\]]+)[】\]]/);
  if (titleMatch) return titleMatch[1].trim();

  const diffStr = String(sheet?.difficulty || '').trim();
  const diffMatch = diffStr.match(/^[【\[]([^】\]]+)[】\]]/);
  if (diffMatch) return diffMatch[1].trim();

  if (diffStr && !STANDARD_DIFFICULTIES.has(diffStr.toLowerCase())) {
    return diffStr;
  }
  return '其他';
}

function encodeRegions(regions) {
  if (!regions || typeof regions !== 'object') return 3; // 預設 jp + intl
  let mask = 0;
  if (regions.jp) mask |= 1;
  if (regions.intl) mask |= 2;
  return mask;
}

function decodeRegions(mask) {
  const num = typeof mask === 'number' ? mask : 3;
  return {
    jp: Boolean(num & 1),
    intl: Boolean(num & 2),
  };
}

function encodeNoteCounts(nc) {
  if (!nc || typeof nc !== 'object') return null;
  const tap = Number(nc.tap) || 0;
  const hold = Number(nc.hold) || 0;
  const slide = Number(nc.slide) || 0;
  const touch = Number(nc.touch) || 0;
  const brk = Number(nc.break) || 0;
  const rawTotal = Number(nc.total);
  const total = Number.isFinite(rawTotal) && rawTotal > 0 ? rawTotal : tap + hold + slide + touch + brk;
  if (total <= 0) return null;
  return [tap, hold, slide, touch, brk, total];
}

function decodeNoteCounts(arr) {
  if (!Array.isArray(arr) || arr.length < 6) return null;
  const [tap, hold, slide, touch, brk, total] = arr;
  return {
    tap: Number(tap) || 0,
    hold: Number(hold) || 0,
    slide: Number(slide) || 0,
    touch: Number(touch) || 0,
    break: Number(brk) || 0,
    total: Number(total) || 0,
  };
}

/**
 * 將原始 dxdata（或靜態備援 JSON）進行欄位瘦身，
 * 僅保留曲庫查詢、BPM、譜師、物量、宴會場前綴與 Rating 計算所需的核心欄位，大幅縮小 localStorage 容量佔用。
 */
export function compactDxData(raw) {
  const versions = Array.isArray(raw?.versions)
    ? raw.versions
        .map((v) => (typeof v === 'string' ? v : v?.version))
        .filter((v) => typeof v === 'string' && v.trim())
    : [];

  const songs = [];
  const rawSongs = Array.isArray(raw?.songs) ? raw.songs : [];

  for (const song of rawSongs) {
    if (!song || !Array.isArray(song.sheets) || song.sheets.length === 0) continue;
    const songId = String(song.songId || song.id || song.title || '').trim();
    const title = String(song.title || songId).trim();
    if (!songId || !title) continue;

    const category = String(song.category || '未分類').trim();
    const songVersion = String(song.version || '').trim();
    const bpmNum = Number(song.bpm);
    const bpm = Number.isFinite(bpmNum) && bpmNum > 0 ? Math.round(bpmNum * 10) / 10 : null;
    const slimSheets = [];

    for (const sheet of song.sheets) {
      if (!sheet) continue;
      const type = normalizeSheetType(sheet.type, category);
      const isUtage = type === 'utage';
      const difficulty = isUtage
        ? String(sheet.difficulty || 'utage').trim()
        : String(sheet.difficulty || 'master').toLowerCase().trim();

      const rawConst =
        typeof sheet.internalLevelValue === 'number' && Number.isFinite(sheet.internalLevelValue)
          ? sheet.internalLevelValue
          : typeof sheet.levelValue === 'number' && Number.isFinite(sheet.levelValue)
            ? sheet.levelValue
            : parseLevelFallback(sheet.level);

      const constant = Math.round(rawConst * 10) / 10;
      const version = String(sheet.version || songVersion || '').trim();
      const intlOverrideVersion = String(
        sheet.regionOverrides?.intl?.version || song.regionOverrides?.intl?.version || ''
      ).trim();
      const jpOverrideVersion = String(
        sheet.regionOverrides?.jp?.version || song.regionOverrides?.jp?.version || ''
      ).trim();
      const intlOverrideConstRaw = sheet.regionOverrides?.intl?.internalLevelValue;
      const intlOverrideConst =
        typeof intlOverrideConstRaw === 'number' && Number.isFinite(intlOverrideConstRaw)
          ? Math.round(intlOverrideConstRaw * 10) / 10
          : null;
      const regionMask = encodeRegions(sheet.regions);
      const noteDesigner = String(sheet.noteDesigner || '').trim();
      const noteCounts = encodeNoteCounts(sheet.noteCounts);
      const comment = typeof sheet.comment === 'string' ? sheet.comment.trim() : '';

      const compactSheet = {
        t: type,
        d: difficulty,
        l: String(sheet.level ?? ''),
        c: constant,
        v: version,
        r: regionMask,
      };
      if (intlOverrideVersion && intlOverrideVersion !== version) {
        compactSheet.vi = intlOverrideVersion;
      }
      if (jpOverrideVersion && jpOverrideVersion !== version) {
        compactSheet.vj = jpOverrideVersion;
      }
      if (intlOverrideConst !== null && intlOverrideConst !== constant) {
        compactSheet.ci = intlOverrideConst;
      }
      if (noteDesigner && noteDesigner !== '-') {
        compactSheet.nd = noteDesigner;
      }
      if (noteCounts) {
        compactSheet.nc = noteCounts;
      }
      if (isUtage) {
        compactSheet.u = extractUtagePrefix(title, sheet);
        if (comment) compactSheet.cm = comment;
      }
      if (Array.isArray(sheet.tags) && sheet.tags.length > 0) {
        compactSheet.tg = sheet.tags
          .map((t) => (typeof t === 'string' ? t.trim() : String(t?.name || '').trim()))
          .filter(Boolean);
      }

      slimSheets.push(compactSheet);
    }

    if (slimSheets.length === 0) continue;

    const compactSong = {
      id: songId,
      ti: title,
      ar: String(song.artist || '').trim(),
      ca: category,
      v: songVersion,
      s: slimSheets,
    };
    const imageName = String(song.imageName || '').trim();
    if (imageName) {
      compactSong.im = imageName;
    }
    if (bpm !== null) {
      compactSong.b = bpm;
    }
    const rawAliases = [
      ...(Array.isArray(song.aliases) ? song.aliases : []),
      ...(Array.isArray(song.searchAcronyms) ? song.searchAcronyms : []),
    ]
      .map((a) => String(a || '').trim())
      .filter(Boolean);
    if (rawAliases.length > 0) {
      compactSong.al = [...new Set(rawAliases)];
    }

    songs.push(compactSong);
  }

  return {
    v: 5,
    versions,
    songs,
  };
}

/**
 * 將瘦身後的快取資料還原為易於查詢與索引的記憶體資料集
 */
export function hydrateDxData(compact, meta) {
  const versions = Array.isArray(compact?.versions) ? [...compact.versions] : [];
  const versionRank = new Map();
  versions.forEach((ver, idx) => versionRank.set(ver, idx));

  const songs = [];
  const songById = new Map();
  const songByTitle = new Map();
  const sheetByKey = new Map();
  const sheetByTitleLookup = new Map();

  for (const s of compact?.songs || []) {
    const hydratedSheets = [];
    let hasUtage = false;
    let hasStandard = false;
    const bpm = typeof s.b === 'number' && Number.isFinite(s.b) ? s.b : null;
    const imageName = typeof s.im === 'string' ? s.im.trim() : '';

    for (const sh of s.s || []) {
      const isUtage = sh.t === 'utage';
      if (isUtage) hasUtage = true;
      else hasStandard = true;

      const key = makeSheetKey(s.id, sh.t, sh.d);
      const sheetObj = {
        key,
        songId: s.id,
        songTitle: s.ti,
        artist: s.ar,
        category: s.ca,
        imageName,
        bpm,
        type: sh.t,
        difficulty: sh.d,
        level: sh.l,
        constant: sh.c,
        intlConstant: typeof sh.ci === 'number' ? sh.ci : null,
        version: sh.v || s.v || '',
        intlVersion: sh.vi || '',
        jpVersion: sh.vj || '',
        regions: decodeRegions(sh.r),
        noteDesigner: sh.nd || '-',
        noteCounts: decodeNoteCounts(sh.nc),
        comment: sh.cm || '',
        apiTags: Array.isArray(sh.tg) ? sh.tg : [],
        isUtage,
        utagePrefix: isUtage ? sh.u || '其他' : '',
      };

      hydratedSheets.push(sheetObj);
      sheetByKey.set(key, sheetObj);

      const titleKey = makeSheetKey(s.ti, sh.t, sh.d);
      if (!sheetByTitleLookup.has(titleKey)) {
        sheetByTitleLookup.set(titleKey, sheetObj);
      }
    }

    const songObj = {
      songId: s.id,
      title: s.ti,
      artist: s.ar,
      category: s.ca,
      imageName,
      bpm,
      apiAliases: Array.isArray(s.al) ? s.al : [],
      version: s.v || hydratedSheets[0]?.version || '',
      isUtage: hasUtage && !hasStandard,
      hasUtage,
      sheets: hydratedSheets,
    };

    songs.push(songObj);
    songById.set(songObj.songId, songObj);
    if (!songByTitle.has(songObj.title)) {
      songByTitle.set(songObj.title, songObj);
    }
  }

  return {
    versions,
    versionRank,
    songs,
    songById,
    songByTitle,
    sheetByKey,
    sheetByTitleLookup,
    meta: { ...meta },
  };
}

export function getSheetVersionForRegion(sheet, region) {
  if (region === 'intl') {
    // 1. 優先套用已知的國際服特例曲目引入版本覆寫（如 魔法仕掛けのファンタジア -> CiRCLE PLUS）
    const songOverride =
      activeIntlOverrides.intlSongVersionOverrides[sheet.songId] ||
      activeIntlOverrides.intlSongVersionOverrides[sheet.songTitle];
    if (songOverride) return songOverride;

    // 2. 次優先套用 dxdata 自帶的 regionOverrides.intl.version
    if (sheet.intlVersion) return sheet.intlVersion;

    // 3. 若該譜面已於國際服開放，但標註的是尚未於國際服正式上線的日服新版本（如 MAGiCAL 先行活動曲），
    //    在國際服下應視為目前國際服大版本（CiRCLE PLUS）引入
    if (
      sheet.regions?.intl &&
      activeIntlOverrides.intlMajorCurrentVersion &&
      activeIntlOverrides.intlExcludedUnreleasedVersions.includes(sheet.version)
    ) {
      return activeIntlOverrides.intlMajorCurrentVersion;
    }
  }
  if (region === 'jp' && sheet.jpVersion) {
    return sheet.jpVersion;
  }
  return sheet.version || '';
}

export function getSheetConstantForRegion(sheet, region) {
  if (region === 'intl' && typeof sheet.intlConstant === 'number') {
    return sheet.intlConstant;
  }
  return sheet.constant;
}

export function getAvailableVersionsForRegion(dataset, region) {
  const present = new Set();
  for (const song of dataset.songs) {
    for (const sheet of song.sheets) {
      if (sheet.isUtage) continue;
      if (!sheet.regions[region]) continue;
      const ver = getSheetVersionForRegion(sheet, region);
      if (ver) present.add(ver);
    }
  }
  const ordered = dataset.versions.filter((v) => present.has(v));
  for (const ver of present) {
    if (!ordered.includes(ver)) ordered.push(ver);
  }
  return ordered.reverse(); // 最新版本排最前
}

export function getLatestVersionForRegion(dataset, region) {
  const available = getAvailableVersionsForRegion(dataset, region);
  if (available.length === 0) {
    return dataset.versions[dataset.versions.length - 1] || '';
  }

  // 國際服優先對應明確設定之現行大版本（若該版本存在於曲庫中，例如 CiRCLE PLUS）
  if (
    region === 'intl' &&
    activeIntlOverrides.intlMajorCurrentVersion &&
    available.includes(activeIntlOverrides.intlMajorCurrentVersion)
  ) {
    return activeIntlOverrides.intlMajorCurrentVersion;
  }

  return available[0];
}

/**
 * 依據區域、手動現行版本覆寫與範圍模式，計算應歸入 B15 的版本清單。
 * - 嚴格只取「當前所選基準版本 ＋ 上一個版本」（scope === 'current-and-prev'）或「僅當前版本」（scope === 'current-only'）。
 * - 當使用者手動選擇舊版本時，絕不會將更晚推出的未來版本納入 B15。
 * - 國際服的少數跨版本先行曲（如 魔法仕掛けのファンタジア）已於 getSheetVersionForRegion() 正確對應至其國際服實際引入版本（CiRCLE PLUS）。
 */
export function getB15VersionsForRegion(
  dataset,
  region,
  { currentVersionOverride = '', scope = 'current-and-prev' } = {}
) {
  if (!dataset) {
    return {
      autoCurrentVersion: '',
      currentVersion: currentVersionOverride || '',
      previousVersion: '',
      b15Versions: currentVersionOverride ? [currentVersionOverride] : [],
    };
  }

  const available = getAvailableVersionsForRegion(dataset, region);
  const autoCurrentVersion = getLatestVersionForRegion(dataset, region);
  const currentVersion =
    currentVersionOverride && available.includes(currentVersionOverride)
      ? currentVersionOverride
      : currentVersionOverride || autoCurrentVersion;

  const fullVersionsDesc = [...dataset.versions].reverse();
  let previousVersion = '';
  const curAvailIdx = available.indexOf(currentVersion);
  if (curAvailIdx >= 0 && curAvailIdx + 1 < available.length) {
    previousVersion = available[curAvailIdx + 1];
  } else {
    const fullIdx = fullVersionsDesc.indexOf(currentVersion);
    if (fullIdx >= 0 && fullIdx + 1 < fullVersionsDesc.length) {
      previousVersion = fullVersionsDesc[fullIdx + 1];
    }
  }

  const b15Versions = [];
  if (currentVersion) b15Versions.push(currentVersion);
  if (scope !== 'current-only' && previousVersion && !b15Versions.includes(previousVersion)) {
    b15Versions.push(previousVersion);
  }

  return {
    autoCurrentVersion,
    currentVersion,
    previousVersion,
    b15Versions,
  };
}

export function getUtagePrefixesForRegion(dataset, region) {
  const prefixes = new Set();
  for (const song of dataset.songs) {
    for (const sheet of song.sheets) {
      if (!sheet.isUtage) continue;
      if (!sheet.regions[region]) continue;
      if (sheet.utagePrefix) prefixes.add(sheet.utagePrefix);
    }
  }
  return [...prefixes].sort((a, b) => a.localeCompare(b, 'ja'));
}

export function getRegularCategoriesForRegion(dataset, region) {
  const categories = new Set();
  for (const song of dataset.songs) {
    if (song.isUtage || song.category === '宴会場') continue;
    const available = song.sheets.some((sh) => !sh.isUtage && sh.regions[region]);
    if (available && song.category) {
      categories.add(song.category);
    }
  }
  return [...categories];
}

export class DxDataService {
  constructor(bus = eventBus) {
    this._eventBus = bus;
    this._memoryDataset = null;
    this._memorySavedAt = 0;
    this._inflightPromise = null;
  }

  getCachedDataset() {
    return this._memoryDataset;
  }

  _readLocalCache() {
    try {
      // 清除舊版結構快取，避免缺少新欄位（BPM / 譜師 / 物量）
      LEGACY_CACHE_KEYS.forEach((oldKey) => {
        try {
          window.localStorage.removeItem(oldKey);
        } catch {
          // ignore
        }
      });
      const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || !parsed.data || parsed.data.v !== 5 || typeof parsed.savedAt !== 'number') {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  _writeLocalCache(compactData, savedAt) {
    try {
      const payload = JSON.stringify({ savedAt, data: compactData });
      window.localStorage.setItem(CACHE_STORAGE_KEY, payload);
      return { stored: true, storageMode: 'localStorage', bytes: payload.length };
    } catch (error) {
      console.warn('[DxDataService] localStorage 寫入失敗，自動降級為記憶體快取:', error);
      return { stored: false, storageMode: 'memory-fallback', bytes: 0 };
    }
  }

  async _fetchJsonWithTimeout(url, timeoutMs = FETCH_TIMEOUT_MS) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return await response.json();
    } finally {
      window.clearTimeout(timer);
    }
  }

  /**
   * 載入曲庫資料：
   * 1. 未過期記憶體快取 / localStorage 24 小時快取（forceRefresh=true 時略過）
   * 2. 公開 API（https://miruku.dxrating.net/api/v1/dxdata）＋欄位瘦身＋快取寫入（超容自動降級為記憶體快取）
   * 3. 失敗時回退至本地靜態備援 JSON（./data/songs-fallback.json）
   */
  async load({ forceRefresh = false } = {}) {
    if (!this._intlOverridesLoaded) {
      this._intlOverridesLoaded = true;
      try {
        const ov = await this._fetchJsonWithTimeout(INTL_OVERRIDES_URL, 3000);
        setIntlVersionOverrides(ov);
      } catch {
        // 離線或測試環境使用內建 DEFAULT_INTL_OVERRIDES
      }
    }

    if (!forceRefresh && this._memoryDataset && Date.now() - this._memorySavedAt < CACHE_TTL_MS) {
      return this._memoryDataset;
    }

    if (this._inflightPromise && !forceRefresh) {
      return this._inflightPromise;
    }

    const task = (async () => {
      const now = Date.now();
      const localCache = this._readLocalCache();

      // 1. 優先讀取未過期的 localStorage 快取
      if (!forceRefresh && localCache && now - localCache.savedAt < CACHE_TTL_MS) {
        const dataset = hydrateDxData(localCache.data, {
          source: 'cache',
          sourceLabel: 'localStorage 24小時快取',
          storageMode: 'localStorage',
          updatedAt: localCache.savedAt,
          songCount: localCache.data.songs?.length || 0,
          warning: '',
        });
        this._memoryDataset = dataset;
        this._memorySavedAt = localCache.savedAt;
        this._eventBus.emit('dxdata:loaded', dataset.meta);
        return dataset;
      }

      // 2. 嘗試從公開 API 抓取最新曲庫
      try {
        const rawApiData = await this._fetchJsonWithTimeout(DXDATA_API_URL);
        const compact = compactDxData(rawApiData);
        if (compact.songs.length === 0) {
          throw new Error('API 回傳曲庫為空');
        }
        const savedAt = Date.now();
        const cacheResult = this._writeLocalCache(compact, savedAt);
        const dataset = hydrateDxData(compact, {
          source: 'api',
          sourceLabel:
            cacheResult.storageMode === 'localStorage'
              ? '公開 API（已寫入 24h 快取）'
              : '公開 API（記憶體降級模式）',
          storageMode: cacheResult.storageMode,
          updatedAt: savedAt,
          songCount: compact.songs.length,
          warning:
            cacheResult.storageMode === 'memory-fallback'
              ? '瀏覽器 localStorage 容量不足或受限，本次曲庫僅暫存於記憶體。'
              : '',
        });
        this._memoryDataset = dataset;
        this._memorySavedAt = savedAt;
        this._eventBus.emit('dxdata:loaded', dataset.meta);
        return dataset;
      } catch (apiError) {
        console.warn('[DxDataService] 無法連線公開 API，準備切換備援:', apiError);

        // 若為非強制刷新且已有舊快取，可先降級為靜態備援或舊快取；此處若無快取一律使用本地靜態 JSON 備援
        if (!forceRefresh && localCache && localCache.data?.songs?.length > 0) {
          const dataset = hydrateDxData(localCache.data, {
            source: 'stale-cache',
            sourceLabel: '離線舊快取（API 暫時無法連線）',
            storageMode: 'localStorage',
            updatedAt: localCache.savedAt,
            songCount: localCache.data.songs.length,
            warning: `無法抓取線上曲庫（${apiError.message}），暫用本機舊快取。`,
          });
          this._memoryDataset = dataset;
          this._memorySavedAt = localCache.savedAt;
          this._eventBus.emit('dxdata:loaded', dataset.meta);
          return dataset;
        }

        // 3. 讀取本地靜態 JSON 備援資料
        const rawFallback = await this._fetchJsonWithTimeout(FALLBACK_DATA_URL, 5000);
        const compactFallback = compactDxData(rawFallback);
        const dataset = hydrateDxData(compactFallback, {
          source: 'fallback',
          sourceLabel: '本地靜態備援曲庫（data/songs-fallback.json）',
          storageMode: 'memory-only',
          updatedAt: Date.now(),
          songCount: compactFallback.songs.length,
          warning: `無法連線公開 API（${apiError.message}），已自動切換為本地備援資料。`,
        });
        this._memoryDataset = dataset;
        this._memorySavedAt = Date.now();
        this._eventBus.emit('dxdata:loaded', dataset.meta);
        return dataset;
      }
    })();

    this._inflightPromise = task;
    try {
      return await task;
    } finally {
      if (this._inflightPromise === task) {
        this._inflightPromise = null;
      }
    }
  }

  clearCache() {
    this._memoryDataset = null;
    this._memorySavedAt = 0;
    try {
      window.localStorage.removeItem(CACHE_STORAGE_KEY);
    } catch {
      // ignore
    }
  }
}

export const dxdataService = new DxDataService(eventBus);
