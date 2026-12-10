import { eventBus } from '../core/eventBus.js';
import {
  getB15VersionsForRegion,
  getSheetVersionForRegion,
  makeSheetKey,
} from './dxdataService.js';
import { normalizeFcStatus, normalizeFsStatus } from './ratingCalculator.js';

export const SCORES_STORAGE_KEY = 'dx_tool_scores_v1';
export const SAMPLE_SCORES_URL = './data/sample-scores.json';
const MAX_RECENT_PLAYS = 50;

const FC_PRIORITY = Object.freeze({
  '': 0,
  fc: 1,
  'fc+': 2,
  ap: 3,
  'ap+': 4,
});

const FS_PRIORITY = Object.freeze({
  '': 0,
  fs: 1,
  'fs+': 2,
  fdx: 3,
  'fdx+': 4,
});

function sanitizeDataImageUrl(raw, maxLen = 350000) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > maxLen) return '';
  if (!/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) return '';
  return trimmed;
}

function sanitizeTrophyRarity(raw) {
  const lower = String(raw || '').trim().toLowerCase();
  if (['normal', 'bronze', 'silver', 'gold', 'rainbow'].includes(lower)) return lower;
  return 'normal';
}

function createEmptyPlayer() {
  return {
    name: '',
    rating: 0,
    trophyText: '',
    trophyRarity: 'normal',
    iconDataUrl: '',
    plateDataUrl: '',
    frameDataUrl: '',
    ratingBaseDataUrl: '',
    courseRankDataUrl: '',
    classRankDataUrl: '',
  };
}

function sanitizePlayer(raw) {
  const base = createEmptyPlayer();
  if (!raw || typeof raw !== 'object') return base;
  base.name = typeof raw.name === 'string' ? raw.name.trim() : '';
  base.rating = Number.isFinite(Number(raw.rating)) && Number(raw.rating) > 0 ? Number(raw.rating) : 0;
  const col = raw.collection && typeof raw.collection === 'object' ? raw.collection : raw;
  base.trophyText = typeof col.trophyText === 'string' ? col.trophyText.trim().slice(0, 80) : '';
  base.trophyRarity = sanitizeTrophyRarity(col.trophyRarity);
  base.iconDataUrl = sanitizeDataImageUrl(col.iconDataUrl);
  base.plateDataUrl = sanitizeDataImageUrl(col.plateDataUrl);
  base.frameDataUrl = sanitizeDataImageUrl(col.frameDataUrl);
  base.ratingBaseDataUrl = sanitizeDataImageUrl(col.ratingBaseDataUrl, 120000);
  base.courseRankDataUrl = sanitizeDataImageUrl(col.courseRankDataUrl, 120000);
  base.classRankDataUrl = sanitizeDataImageUrl(col.classRankDataUrl, 120000);
  return base;
}

function sanitizePlayCount(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number.parseInt(raw, 10);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function sanitizeDxScore(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number.parseInt(String(raw).replace(/,/g, ''), 10);
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

function sanitizeDxStars(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  const num = Number.parseInt(raw, 10);
  if (!Number.isFinite(num) || num < 0 || num > 5) return null;
  return num;
}

function sanitizeRecord(raw) {
  if (!raw || typeof raw !== 'object') return null;

  const songId = String(raw.songId || raw.title || '').trim();
  const type = String(raw.type || raw.chartType || '').trim().toLowerCase();
  const difficulty = String(raw.difficulty || '').trim().toLowerCase();
  const achievement = Number(raw.achievement);

  if (!songId || !type || !difficulty) return null;
  if (type === 'utage' || type.startsWith('utage')) return null;
  if (!['std', 'dx'].includes(type)) return null;
  if (!Number.isFinite(achievement) || achievement < 0 || achievement > 101) return null;

  const roundedAcc = Math.round(achievement * 10000) / 10000;
  const fcStatus = normalizeFcStatus(raw.fcStatus);
  const fsStatus = normalizeFsStatus(raw.fsStatus);
  const key = makeSheetKey(songId, type, difficulty);
  const playCount = sanitizePlayCount(raw.playCount);
  const dxScore = sanitizeDxScore(raw.dxScore);
  const dxStars = sanitizeDxStars(raw.dxStars);

  return {
    key,
    songId,
    type,
    difficulty,
    achievement: roundedAcc,
    fcStatus,
    fsStatus,
    dxScore,
    dxStars,
    playCount,
    updatedAt:
      typeof raw.updatedAt === 'string' && raw.updatedAt ? raw.updatedAt : new Date().toISOString(),
  };
}

function sanitizeRecentPlay(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const songId = String(raw.songId || raw.title || '').trim();
  const type = String(raw.type || raw.chartType || 'dx').trim().toLowerCase();
  const difficulty = String(raw.difficulty || '').trim().toLowerCase();
  const achievement = Number(raw.achievement);

  if (!songId || !difficulty) return null;
  if (!['std', 'dx', 'utage'].includes(type)) return null;
  if (!Number.isFinite(achievement) || achievement < 0 || achievement > 101) return null;

  const trackNoRaw = Number.parseInt(raw.trackNo ?? raw.track, 10);
  const trackNo = Number.isFinite(trackNoRaw) && trackNoRaw >= 1 && trackNoRaw <= 4 ? trackNoRaw : null;

  return {
    key: makeSheetKey(songId, type, difficulty),
    songId,
    type,
    difficulty,
    achievement: Math.round(achievement * 10000) / 10000,
    fcStatus: normalizeFcStatus(raw.fcStatus),
    trackNo,
    playedAt: typeof raw.playedAt === 'string' ? raw.playedAt.trim() : '',
    isNewRecord: Boolean(raw.isNewRecord),
  };
}

export class ScoresStore {
  constructor(bus = eventBus) {
    this._eventBus = bus;
    const loaded = this._load();
    /** @type {Map<string, object>} */
    this._records = loaded.records;
    /** @type {{ name: string, rating: number }} */
    this._player = loaded.player;
    /** @type {object[]} */
    this._recentPlays = loaded.recentPlays;
  }

  _load() {
    const map = new Map();
    let player = createEmptyPlayer();
    let recentPlays = [];
    try {
      const raw = window.localStorage.getItem(SCORES_STORAGE_KEY);
      if (!raw) return { records: map, player, recentPlays };
      const parsed = JSON.parse(raw);
      const list = Array.isArray(parsed)
        ? parsed
        : Array.isArray(parsed?.records)
          ? parsed.records
          : [];
      for (const item of list) {
        const clean = sanitizeRecord(item);
        if (clean) map.set(clean.key, clean);
      }
      if (parsed && typeof parsed === 'object' && parsed.player && typeof parsed.player === 'object') {
        player = sanitizePlayer(parsed.player);
      }
      if (Array.isArray(parsed?.recentPlays)) {
        recentPlays = parsed.recentPlays
          .map(sanitizeRecentPlay)
          .filter(Boolean)
          .slice(0, MAX_RECENT_PLAYS);
      }
    } catch (error) {
      console.warn('[ScoresStore] 讀取本機成績失敗:', error);
    }
    return { records: map, player, recentPlays };
  }

  _save() {
    try {
      const payload = {
        schemaVersion: '1.1.0',
        updatedAt: new Date().toISOString(),
        player: { ...this._player },
        records: this.getAll(),
        recentPlays: this._recentPlays.slice(0, MAX_RECENT_PLAYS),
      };
      window.localStorage.setItem(SCORES_STORAGE_KEY, JSON.stringify(payload));
    } catch (error) {
      console.error('[ScoresStore] 寫入本機成績失敗:', error);
    }
  }

  getPlayer() {
    return { ...this._player };
  }

  setPlayerName(name) {
    const cleaned = String(name ?? '').trim();
    if (this._player.name === cleaned) return;
    this._player.name = cleaned;
    this._save();
  }

  getRecentPlays() {
    return this._recentPlays.map((p) => ({ ...p }));
  }

  _emitChange(action) {
    this._eventBus.emit('scores:updated', {
      action,
      count: this._records.size,
      recentCount: this._recentPlays.length,
    });
  }

  getAll() {
    return [...this._records.values()];
  }

  getByKey(key) {
    return this._records.get(key) || null;
  }

  count() {
    return this._records.size;
  }

  upsert(rawRecord) {
    const clean = sanitizeRecord({
      ...rawRecord,
      updatedAt: new Date().toISOString(),
    });
    if (!clean) {
      return { ok: false, error: '成績欄位無效（達成率需介於 0 ~ 101%，且不含宴會場譜面）' };
    }
    const existing = this._records.get(clean.key);
    // 若本次未輸入 playCount / dxScore / dxStars / fsStatus，保留原有已記錄值
    if (existing) {
      if (clean.playCount === null && existing.playCount !== null) clean.playCount = existing.playCount;
      if (clean.dxScore === null && existing.dxScore !== null) clean.dxScore = existing.dxScore;
      if (clean.dxStars === null && existing.dxStars !== null) clean.dxStars = existing.dxStars;
      if (!clean.fsStatus && existing.fsStatus) clean.fsStatus = existing.fsStatus;
    }
    this._records.set(clean.key, clean);
    this._save();
    this._emitChange(existing ? 'update' : 'add');
    return { ok: true, record: clean, existed: Boolean(existing) };
  }

  remove(key) {
    if (!this._records.has(key)) return false;
    this._records.delete(key);
    this._save();
    this._emitChange('remove');
    return true;
  }

  clearAll() {
    this._records.clear();
    this._player = createEmptyPlayer();
    this._recentPlays = [];
    this._save();
    this._emitChange('clear');
  }

  exportJson() {
    const payload = {
      schemaVersion: '1.1.0',
      exportedAt: new Date().toISOString(),
      source: 'manual-export',
      player: { ...this._player },
      records: this.getAll().map(
        ({
          songId,
          type,
          difficulty,
          achievement,
          fcStatus,
          fsStatus,
          dxScore,
          dxStars,
          playCount,
          updatedAt,
        }) => {
          const item = { songId, type, difficulty, achievement, fcStatus, updatedAt };
          if (fsStatus) item.fsStatus = fsStatus;
          if (dxScore !== null) item.dxScore = dxScore;
          if (dxStars !== null) item.dxStars = dxStars;
          if (playCount !== null) item.playCount = playCount;
          return item;
        }
      ),
      recentPlays: this.getRecentPlays().map(
        ({ songId, type, difficulty, achievement, fcStatus, trackNo, playedAt, isNewRecord }) => ({
          songId,
          type,
          difficulty,
          achievement,
          fcStatus,
          trackNo,
          playedAt,
          isNewRecord,
        })
      ),
    };
    return JSON.stringify(payload, null, 2);
  }

  /**
   * 匯入 JSON 成績字串（含個人最佳成績、遊玩次數與最近 50 首遊玩紀錄）
   * @param {string} jsonText
   * @param {'replace' | 'merge-best' | 'merge-overwrite'} [mode='merge-best']
   */
  importJson(jsonText, mode = 'merge-best') {
    let parsed;
    try {
      parsed = JSON.parse(jsonText);
    } catch (error) {
      return {
        ok: false,
        error: `JSON 格式解析失敗：${error.message}`,
      };
    }

    const rawRecords = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.records)
        ? parsed.records
        : null;

    if (!rawRecords) {
      return {
        ok: false,
        error: '找不到有效的 records 陣列欄位，請確認 JSON 格式是否正確。',
      };
    }

    const nextMap = mode === 'replace' ? new Map() : new Map(this._records);
    let addedCount = 0;
    let updatedCount = 0;
    let skippedCount = 0;

    for (const item of rawRecords) {
      const clean = sanitizeRecord(item);
      if (!clean) {
        skippedCount += 1;
        continue;
      }

      const existing = nextMap.get(clean.key);
      if (!existing) {
        nextMap.set(clean.key, clean);
        addedCount += 1;
        continue;
      }

      if (mode === 'merge-best') {
        const betterAcc = Math.max(existing.achievement, clean.achievement);
        const betterFc =
          FC_PRIORITY[clean.fcStatus] > FC_PRIORITY[existing.fcStatus]
            ? clean.fcStatus
            : existing.fcStatus;
        const betterFs =
          FS_PRIORITY[clean.fsStatus || ''] > FS_PRIORITY[existing.fsStatus || '']
            ? clean.fsStatus
            : existing.fsStatus || '';
        const mergedPlayCount =
          existing.playCount === null && clean.playCount === null
            ? null
            : Math.max(existing.playCount || 0, clean.playCount || 0);
        const mergedDxScore =
          existing.dxScore === null && clean.dxScore === null
            ? null
            : Math.max(existing.dxScore || 0, clean.dxScore || 0);
        const mergedDxStars =
          existing.dxStars === null && clean.dxStars === null
            ? null
            : Math.max(existing.dxStars || 0, clean.dxStars || 0);

        if (
          betterAcc !== existing.achievement ||
          betterFc !== existing.fcStatus ||
          betterFs !== (existing.fsStatus || '') ||
          mergedPlayCount !== existing.playCount ||
          mergedDxScore !== existing.dxScore ||
          mergedDxStars !== existing.dxStars
        ) {
          nextMap.set(clean.key, {
            ...existing,
            achievement: betterAcc,
            fcStatus: betterFc,
            fsStatus: betterFs,
            playCount: mergedPlayCount,
            dxScore: mergedDxScore,
            dxStars: mergedDxStars,
            updatedAt: clean.updatedAt,
          });
          updatedCount += 1;
        } else {
          skippedCount += 1;
        }
      } else {
        // 'replace' 或 'merge-overwrite'
        if (mode !== 'replace') {
          if (clean.playCount === null && existing.playCount !== null) clean.playCount = existing.playCount;
          if (clean.dxScore === null && existing.dxScore !== null) clean.dxScore = existing.dxScore;
          if (clean.dxStars === null && existing.dxStars !== null) clean.dxStars = existing.dxStars;
          if (!clean.fsStatus && existing.fsStatus) clean.fsStatus = existing.fsStatus;
        }
        nextMap.set(clean.key, clean);
        updatedCount += 1;
      }
    }

    this._records = nextMap;

    // 同步讀取玩家名稱、官方 Rating 與玩家收藏外觀（頭像／稱號／姓名框橫幅／段位／階級）
    const incomingPlayer = sanitizePlayer({
      ...(parsed?.player && typeof parsed.player === 'object' ? parsed.player : {}),
      name:
        parsed?.player?.name ||
        parsed?.playerName ||
        parsed?.username ||
        parsed?.nickname ||
        '',
    });

    if (mode === 'replace') {
      this._player = incomingPlayer;
    } else {
      if (incomingPlayer.name) this._player.name = incomingPlayer.name;
      if (incomingPlayer.rating > 0) this._player.rating = incomingPlayer.rating;
      if (incomingPlayer.trophyText) {
        this._player.trophyText = incomingPlayer.trophyText;
        this._player.trophyRarity = incomingPlayer.trophyRarity;
      }
      if (incomingPlayer.iconDataUrl) this._player.iconDataUrl = incomingPlayer.iconDataUrl;
      if (incomingPlayer.plateDataUrl) this._player.plateDataUrl = incomingPlayer.plateDataUrl;
      if (incomingPlayer.frameDataUrl) this._player.frameDataUrl = incomingPlayer.frameDataUrl;
      if (incomingPlayer.ratingBaseDataUrl) this._player.ratingBaseDataUrl = incomingPlayer.ratingBaseDataUrl;
      if (incomingPlayer.courseRankDataUrl) this._player.courseRankDataUrl = incomingPlayer.courseRankDataUrl;
      if (incomingPlayer.classRankDataUrl) this._player.classRankDataUrl = incomingPlayer.classRankDataUrl;
    }

    // 同步讀取最近 50 首遊玩紀錄（若有提供）
    let recentCount = this._recentPlays.length;
    if (Array.isArray(parsed?.recentPlays)) {
      this._recentPlays = parsed.recentPlays
        .map(sanitizeRecentPlay)
        .filter(Boolean)
        .slice(0, MAX_RECENT_PLAYS);
      recentCount = this._recentPlays.length;
    } else if (mode === 'replace') {
      this._recentPlays = [];
      recentCount = 0;
    }

    this._save();
    this._emitChange('import');

    return {
      ok: true,
      mode,
      playerName: this._player.name,
      addedCount,
      updatedCount,
      skippedCount,
      recentCount,
      totalCount: this._records.size,
    };
  }

  /**
   * 產生對應目前成績集的 50 首模擬最近遊玩紀錄（包含 3 首與 4 首投幣局、重複常玩與卡關下滑情境），
   * 方便於載入範例測試成績時一次驗收「成績分析」所有 5 項功能。
   */
  _buildSampleRecentPlays(recordsList) {
    if (!recordsList || recordsList.length === 0) return [];

    // 挑選常玩與卡關範例曲
    const featured = recordsList.slice(0, Math.min(20, recordsList.length));
    const stuckCandidates = featured.filter((r) => r.achievement >= 100.1 && r.achievement < 100.5).slice(0, 3);
    const frequentCandidates = featured.slice(0, 4);

    // 規劃 50 首的投幣局（混合 3 首局與 4 首局，共 50 首：4*8 + 3*6 = 50）
    const sessionSizes = [4, 3, 4, 4, 3, 4, 3, 4, 3, 4, 4, 3, 4, 3]; // sum = 50
    const recentPlays = [];
    let cursorTime = Date.now() - 15 * 60 * 1000;
    let pickIdx = 0;

    for (let s = 0; s < sessionSizes.length; s++) {
      const size = sessionSizes[s];
      // 同一局內由 TRACK size 倒數到 TRACK 1（符合官網最新在上順序）
      for (let track = size; track >= 1; track--) {
        let baseRec;
        let acc;
        let isNewRecord = false;

        if (stuckCandidates.length > 0 && pickIdx % 6 === 1) {
          // 模擬可能卡關的譜面（< 100.5 且比個人最佳低 0.35% ~ 0.65%）
          baseRec = stuckCandidates[pickIdx % stuckCandidates.length];
          const drop = 0.38 + (pickIdx % 3) * 0.12;
          acc = Math.max(95, Number((baseRec.achievement - drop).toFixed(4)));
        } else if (frequentCandidates.length > 0 && pickIdx % 5 === 0) {
          // 模擬最近常玩的譜面
          baseRec = frequentCandidates[pickIdx % frequentCandidates.length];
          acc = Number(Math.max(97, baseRec.achievement - 0.12).toFixed(4));
        } else {
          baseRec = recordsList[pickIdx % recordsList.length];
          const delta = pickIdx % 7 === 0 ? 0 : (pickIdx % 4) * 0.09;
          acc = Number(Math.max(95, baseRec.achievement - delta).toFixed(4));
          isNewRecord = delta === 0 && pickIdx < 12;
        }

        const d = new Date(cursorTime);
        const pad = (n) => String(n).padStart(2, '0');
        const playedAt = `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;

        recentPlays.push({
          key: baseRec.key,
          songId: baseRec.songId,
          type: baseRec.type,
          difficulty: baseRec.difficulty,
          achievement: acc,
          fcStatus: acc >= baseRec.achievement ? baseRec.fcStatus : '',
          trackNo: track,
          playedAt,
          isNewRecord,
        });

        cursorTime -= 3 * 60 * 1000; // 同局每首歌間隔約 3 分鐘
        pickIdx += 1;
      }
      cursorTime -= 45 * 60 * 1000; // 不同投幣局間隔較長
    }

    return recentPlays.slice(0, MAX_RECENT_PLAYS);
  }

  /**
   * 載入範例測試成績（含遊玩次數、差一點達標範例與最近 50 首投幣紀錄）
   */
  async loadSampleScores({
    dataset,
    region = 'intl',
    currentVersionOverride = '',
    b15VersionScope = 'current-and-prev',
  } = {}) {
    let baseRecords = [];
    try {
      const response = await fetch(SAMPLE_SCORES_URL, { headers: { Accept: 'application/json' } });
      if (response.ok) {
        const parsed = await response.json();
        if (Array.isArray(parsed?.records)) {
          baseRecords = parsed.records;
        }
      }
    } catch {
      // ignore
    }

    const { b15Versions } = getB15VersionsForRegion(dataset, region, {
      currentVersionOverride,
      scope: b15VersionScope,
    });
    const b15VersionSet = new Set(b15Versions);

    const selectedByKey = new Map();
    let oldCount = 0;
    let newCount = 0;

    let sampleIdx = 0;
    const sampleStarsPool = [1, 2, 3, 2, 1, 4, 0, 2, 5, 1];
    const sampleFsPool = ['', '', 'fs', '', 'fs+', '', 'fdx', ''];
    for (const raw of baseRecords) {
      const clean = sanitizeRecord(raw);
      if (!clean) continue;
      const playCount = clean.playCount ?? (4 + ((sampleIdx * 7) % 28));
      const dxStars = clean.dxStars ?? sampleStarsPool[sampleIdx % sampleStarsPool.length];
      const fsStatus = clean.fsStatus || sampleFsPool[sampleIdx % sampleFsPool.length];
      sampleIdx += 1;

      if (!dataset) {
        selectedByKey.set(clean.key, { ...clean, playCount, dxStars, fsStatus });
        continue;
      }
      const sheet = dataset.sheetByKey.get(clean.key) || dataset.sheetByTitleLookup.get(clean.key);
      if (!sheet || sheet.isUtage) continue;
      const matchedRecord = {
        ...clean,
        key: sheet.key,
        songId: sheet.songId,
        playCount,
        dxStars,
        fsStatus,
      };
      if (selectedByKey.has(matchedRecord.key)) continue;
      selectedByKey.set(matchedRecord.key, matchedRecord);
      const ver = getSheetVersionForRegion(sheet, region);
      if (b15VersionSet.has(ver)) newCount += 1;
      else oldCount += 1;
    }

    if (dataset && (oldCount < 38 || newCount < 17)) {
      const oldCandidates = [];
      const newCandidates = [];

      for (const song of dataset.songs) {
        for (const sheet of song.sheets) {
          if (sheet.isUtage || !sheet.regions[region]) continue;
          if (selectedByKey.has(sheet.key)) continue;
          if (sheet.difficulty !== 'master' && sheet.difficulty !== 'expert') continue;
          const ver = getSheetVersionForRegion(sheet, region);
          if (b15VersionSet.has(ver)) newCandidates.push(sheet);
          else oldCandidates.push(sheet);
        }
      }

      const sortDesc = (a, b) => b.constant - a.constant;
      oldCandidates.sort(sortDesc);
      newCandidates.sort(sortDesc);

      const sampleFcPool = ['ap+', 'ap', 'fc+', 'fc', ''];
      // 刻意混入幾個 100.42%、99.92% 等「差一些」範例分數方便驗證分析頁
      const accPattern = [100.72, 100.58, 100.44, 100.38, 100.18, 99.94, 99.89, 100.62, 100.41, 100.25];

      let idx = 0;
      for (const sheet of oldCandidates) {
        if (oldCount >= 38) break;
        const acc = Number(accPattern[idx % accPattern.length].toFixed(4));
        selectedByKey.set(sheet.key, {
          key: sheet.key,
          songId: sheet.songId,
          type: sheet.type,
          difficulty: sheet.difficulty,
          achievement: acc,
          fcStatus: acc >= 100.5 ? sampleFcPool[idx % sampleFcPool.length] : '',
          fsStatus: sampleFsPool[idx % sampleFsPool.length],
          dxScore: null,
          dxStars: sampleStarsPool[idx % sampleStarsPool.length],
          playCount: 5 + ((idx * 5) % 24),
          updatedAt: new Date().toISOString(),
        });
        oldCount += 1;
        idx += 1;
      }

      idx = 0;
      for (const sheet of newCandidates) {
        if (newCount >= 17) break;
        const acc = Number(accPattern[(idx + 2) % accPattern.length].toFixed(4));
        selectedByKey.set(sheet.key, {
          key: sheet.key,
          songId: sheet.songId,
          type: sheet.type,
          difficulty: sheet.difficulty,
          achievement: acc,
          fcStatus: acc >= 100.5 ? sampleFcPool[idx % sampleFcPool.length] : '',
          fsStatus: sampleFsPool[(idx + 2) % sampleFsPool.length],
          dxScore: null,
          dxStars: sampleStarsPool[(idx + 1) % sampleStarsPool.length],
          playCount: 3 + ((idx * 6) % 20),
          updatedAt: new Date().toISOString(),
        });
        newCount += 1;
        idx += 1;
      }
    }

    this._records = selectedByKey;
    if (!this._player.name) {
      this._player.name = 'Sample Player';
    }
    this._recentPlays = this._buildSampleRecentPlays(this.getAll());
    this._save();
    this._emitChange('load-sample');

    return {
      ok: true,
      totalCount: this._records.size,
      recentCount: this._recentPlays.length,
      oldCount,
      newCount,
    };
  }
}

export const scoresStore = new ScoresStore(eventBus);
