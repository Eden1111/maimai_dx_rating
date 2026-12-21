import { eventBus } from '../core/eventBus.js';
import { makeSheetKey } from './dxdataService.js';
import { normalizeFcStatus, normalizeFsStatus } from './ratingCalculator.js';

export const SCORES_STORAGE_KEY = 'dx_tool_scores_v1';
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
}

export const scoresStore = new ScoresStore(eventBus);
