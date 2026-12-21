import {
  getSheetConstantForRegion,
  getSheetVersionForRegion,
  makeSheetKey,
} from './dxdataService.js';
import { calculateSingleRating, getRankInfo } from './ratingCalculator.js';

const CREDIT_MAX_GAP_MS = 30 * 60 * 1000; // 同局相鄰曲目最大間隔 30 分鐘

export const PUSH_TARGET_TIERS = Object.freeze([
  { achievement: 100.5, rank: 'SSS+' },
  { achievement: 100.0, rank: 'SSS' },
  { achievement: 99.5, rank: 'SS+' },
  { achievement: 99.0, rank: 'SS' },
]);

function parsePlayedAtMs(text) {
  if (!text) return null;
  const normalized = String(text).trim().replace(/\//g, '-');
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : null;
}

function resolveSheet(dataset, key, songId, type, difficulty) {
  if (!dataset) return null;
  const k = key || makeSheetKey(songId, type, difficulty);
  return dataset.sheetByKey?.get(k) || dataset.sheetByTitleLookup?.get(k) || null;
}

function findBestRecord(recordsByKey, play, sheet) {
  if (!recordsByKey || recordsByKey.size === 0) return null;
  return (
    recordsByKey.get(play.key) ||
    (sheet ? recordsByKey.get(sheet.key) : null) ||
    (sheet ? recordsByKey.get(makeSheetKey(sheet.songTitle, sheet.type, sheet.difficulty)) : null) ||
    null
  );
}

/**
 * 1. 將最近 50 首遊玩紀錄依一次投幣的 3 或 4 首歌曲自動分隔為一局（Credit Session）
 */
export function groupRecentPlaysIntoCredits(
  recentPlays,
  { recordsByKey = new Map(), dataset = null, region = 'intl' } = {}
) {
  const list = Array.isArray(recentPlays) ? recentPlays.slice(0, 50) : [];
  if (list.length === 0) return [];

  const enriched = list.map((play, idx) => {
    const sheet = resolveSheet(dataset, play.key, play.songId, play.type, play.difficulty);
    const bestRec = findBestRecord(recordsByKey, play, sheet);
    const bestAcc = bestRec ? bestRec.achievement : null;
    const deltaFromBest =
      bestAcc !== null ? Math.round((play.achievement - bestAcc) * 10000) / 10000 : null;

    return {
      ...play,
      index: idx,
      title: sheet?.songTitle || play.songId,
      level: sheet?.level || '',
      constant: sheet ? getSheetConstantForRegion(sheet, region) : null,
      version: sheet ? getSheetVersionForRegion(sheet, region) : '',
      bestAchievement: bestAcc,
      lifetimePlayCount: bestRec?.playCount ?? null,
      deltaFromBest,
      playedAtMs: parsePlayedAtMs(play.playedAt),
    };
  });

  // 官網最近紀錄為「由新到舊」（例如 TRACK 04 -> 03 -> 02 -> 01）
  const rawSessions = [];
  let current = [];

  for (let i = 0; i < enriched.length; i++) {
    const item = enriched[i];
    if (current.length === 0) {
      current.push(item);
      continue;
    }

    const prev = current[current.length - 1];
    let shouldSplit = false;

    // 規則 A：前一條（較新）已經是 TRACK 01，則下一條（較舊）必屬前一局
    if (prev.trackNo === 1) {
      shouldSplit = true;
    }
    // 規則 B：較舊的 TRACK 編號 >= 較新的 TRACK 編號（例如 TRACK 01 後面遇到 TRACK 03 或 04）
    else if (item.trackNo !== null && prev.trackNo !== null && item.trackNo >= prev.trackNo) {
      shouldSplit = true;
    }
    // 規則 C：相鄰兩首時間差超過 30 分鐘
    else if (
      item.playedAtMs !== null &&
      prev.playedAtMs !== null &&
      Math.abs(prev.playedAtMs - item.playedAtMs) > CREDIT_MAX_GAP_MS
    ) {
      shouldSplit = true;
    }
    // 規則 D：單局最多 4 首（無 trackNo 時亦以此防呆切分）
    else if (current.length >= 4) {
      shouldSplit = true;
    }

    if (shouldSplit) {
      rawSessions.push(current);
      current = [item];
    } else {
      current.push(item);
    }
  }
  if (current.length > 0) rawSessions.push(current);

  return rawSessions.map((items, sIdx) => {
    // 局內轉為 TRACK 01 -> 02 -> 03 (-> 04) 順序方便閱讀
    const orderedTracks = [...items].reverse();
    const startTime = orderedTracks[0]?.playedAt || '';
    const endTime = orderedTracks[orderedTracks.length - 1]?.playedAt || '';
    return {
      sessionNumber: sIdx + 1,
      trackCount: orderedTracks.length,
      startTime,
      endTime,
      tracks: orderedTracks,
    };
  });
}

/**
 * 2. 從最近 50 首遊玩紀錄中統計常玩譜面（依最近遊玩次數由高到低）
 */
export function analyzeFrequentlyPlayed(
  recentPlays,
  { recordsByKey = new Map(), dataset = null, region = 'intl' } = {}
) {
  const list = Array.isArray(recentPlays) ? recentPlays.slice(0, 50) : [];
  if (list.length === 0) return [];

  const groups = new Map();
  list.forEach((play, idx) => {
    const sheet = resolveSheet(dataset, play.key, play.songId, play.type, play.difficulty);
    const key = sheet?.key || play.key;
    if (!groups.has(key)) {
      const bestRec = findBestRecord(recordsByKey, play, sheet);
      groups.set(key, {
        key,
        songId: sheet?.songId || play.songId,
        title: sheet?.songTitle || play.songId,
        type: play.type,
        difficulty: play.difficulty,
        level: sheet?.level || '',
        constant: sheet ? getSheetConstantForRegion(sheet, region) : null,
        recentCount: 0,
        sumAcc: 0,
        maxRecentAcc: 0,
        latestAcc: play.achievement,
        lastPlayedAt: play.playedAt || '',
        latestIndex: idx,
        bestAchievement: bestRec ? bestRec.achievement : play.achievement,
        lifetimePlayCount: bestRec?.playCount ?? null,
      });
    }
    const g = groups.get(key);
    g.recentCount += 1;
    g.sumAcc += play.achievement;
    if (play.achievement > g.maxRecentAcc) g.maxRecentAcc = play.achievement;
    if (play.achievement > g.bestAchievement) g.bestAchievement = play.achievement;
  });

  const rows = [...groups.values()].map((g) => ({
    ...g,
    avgRecentAcc: Math.round((g.sumAcc / g.recentCount) * 10000) / 10000,
  }));

  rows.sort((a, b) => {
    if (b.recentCount !== a.recentCount) return b.recentCount - a.recentCount;
    return a.latestIndex - b.latestIndex;
  });

  // 優先回傳最近遊玩 >= 2 次者；若全部都只玩 1 次則回傳前 10 首
  const repeated = rows.filter((r) => r.recentCount >= 2);
  return repeated.length > 0 ? repeated : rows.slice(0, 10);
}

/**
 * 3. 偵測可能卡關的譜面：
 *    - 最近 50 首內遊玩次數 >= 2 次
 *    - 最新一次成績在 100.5% 以下，且相比個人最佳成績下滑 >= 0.3%
 *    - 若前期先打出較低分數、後期已逐步打上來（最新一次高於最近 50 首先前最高分）則不算卡關；
 *      除非最後又繼續打出更低（或未超越先前高點）的下滑分數
 */
export function analyzeStuckCharts(
  recentPlays,
  { recordsByKey = new Map(), dataset = null, region = 'intl' } = {}
) {
  const list = Array.isArray(recentPlays) ? recentPlays.slice(0, 50) : [];
  if (list.length === 0) return [];

  const groups = new Map();
  list.forEach((play, idx) => {
    if (play.type === 'utage') return;
    const sheet = resolveSheet(dataset, play.key, play.songId, play.type, play.difficulty);
    const key = sheet?.key || play.key;
    const bestRec = findBestRecord(recordsByKey, play, sheet);
    if (!groups.has(key)) {
      groups.set(key, {
        key,
        songId: sheet?.songId || play.songId,
        title: sheet?.songTitle || play.songId,
        type: play.type,
        difficulty: play.difficulty,
        level: sheet?.level || '',
        constant: sheet ? getSheetConstantForRegion(sheet, region) : null,
        bestAchievement: bestRec ? bestRec.achievement : play.achievement,
        lifetimePlayCount: bestRec?.playCount ?? null,
        recentCount: 0,
        slumpCount: 0,
        sumAcc: 0,
        maxDrop: 0,
        latestAcc: play.achievement,
        lastPlayedAt: play.playedAt || '',
        latestIndex: idx,
        plays: [],
      });
    }
    const g = groups.get(key);
    g.recentCount += 1;
    g.sumAcc += play.achievement;
    if (play.achievement > g.bestAchievement) g.bestAchievement = play.achievement;
    g.plays.push(play.achievement);
  });

  const stuck = [];
  for (const g of groups.values()) {
    // 條件 1：最近 50 首內必須至少遊玩 2 次
    if (g.recentCount < 2) continue;

    // g.plays 依最近紀錄「由新到舊」排列：g.plays[0] 為最新一次，g.plays.slice(1) 為先前紀錄
    const latestAcc = g.plays[0];
    const prevMaxAcc = Math.max(...g.plays.slice(1));
    const latestDrop = Math.round((g.bestAchievement - latestAcc) * 10000) / 10000;

    // 條件 2：最新一次必須仍低於 100.5% 且較個人最佳下滑 >= 0.3%（若後面已拉回最佳附近或 SSS+ 則不算卡關）
    if (latestAcc >= 100.5 || latestDrop < 0.3) continue;

    // 條件 3：若前期先打低分、後面持續打上來（最新一次高於先前所有紀錄）不算卡關；
    // 只有最後又打出更低或持平於先前高點的分數才算卡關
    if (latestAcc > prevMaxAcc) continue;

    let slumpCount = 0;
    let maxDrop = 0;
    for (const acc of g.plays) {
      const drop = Math.round((g.bestAchievement - acc) * 10000) / 10000;
      if (acc < 100.5 && drop >= 0.3) {
        slumpCount += 1;
        if (drop > maxDrop) maxDrop = drop;
      }
    }
    const avgRecentAcc = Math.round((g.sumAcc / g.recentCount) * 10000) / 10000;
    const avgDrop = Math.round((g.bestAchievement - avgRecentAcc) * 10000) / 10000;

    stuck.push({
      key: g.key,
      songId: g.songId,
      title: g.title,
      type: g.type,
      difficulty: g.difficulty,
      level: g.level,
      constant: g.constant,
      bestAchievement: g.bestAchievement,
      lifetimePlayCount: g.lifetimePlayCount,
      recentCount: g.recentCount,
      slumpCount,
      avgRecentAcc,
      latestAcc,
      latestDrop,
      avgDrop,
      maxDrop,
      lastPlayedAt: g.lastPlayedAt,
      isHighFrequency: slumpCount >= 2,
    });
  }

  stuck.sort((a, b) => {
    if (b.slumpCount !== a.slumpCount) return b.slumpCount - a.slumpCount;
    if (b.recentCount !== a.recentCount) return b.recentCount - a.recentCount;
    if (b.latestDrop !== a.latestDrop) return b.latestDrop - a.latestDrop;
    return b.avgDrop - a.avgDrop;
  });

  return stuck;
}

/**
 * 4. 差一些的譜面：個人最佳成績距離 100.0000% 或 100.5000% 差不到 0.15%（0 < 差值 <= 0.15%）
 */
export function analyzeNearMissCharts({
  records = [],
  dataset = null,
  region = 'intl',
  b50 = null,
  apBonusEnabled = true,
} = {}) {
  const b15VersionSet = new Set(b50?.b15Versions || []);
  const inB15Keys = new Set((b50?.b15 || []).map((e) => e.key));
  const inB35Keys = new Set((b50?.b35 || []).map((e) => e.key));
  const b15Floor = b50?.b15Floor || 0;
  const b35Floor = b50?.b35Floor || 0;

  const near1005 = [];
  const near1000 = [];

  for (const rec of records) {
    if (!rec || rec.type === 'utage') continue;
    const acc = Number(rec.achievement);
    if (!Number.isFinite(acc)) continue;

    let targetAchievement = null;
    let targetRank = '';

    if (acc >= 100.35 && acc < 100.5) {
      targetAchievement = 100.5;
      targetRank = 'SSS+';
    } else if (acc >= 99.85 && acc < 100.0) {
      targetAchievement = 100.0;
      targetRank = 'SSS';
    } else {
      continue;
    }

    const sheet = resolveSheet(dataset, rec.key, rec.songId, rec.type, rec.difficulty);
    if (sheet?.isUtage) continue;

    const constant = sheet ? getSheetConstantForRegion(sheet, region) : null;
    const version = sheet ? getSheetVersionForRegion(sheet, region) : '';
    const isB15 = Boolean(version && b15VersionSet.has(version));
    const bucket = isB15 ? 'B15' : 'B35';
    const gap = Math.round((targetAchievement - acc) * 10000) / 10000;

    let currentRating = null;
    let targetRating = null;
    let singleGain = 0;
    let b50Gain = 0;

    if (constant !== null) {
      currentRating = calculateSingleRating({
        constant,
        achievement: acc,
        fcStatus: rec.fcStatus,
        apBonusEnabled,
      }).rating;
      targetRating = calculateSingleRating({
        constant,
        achievement: targetAchievement,
        fcStatus: rec.fcStatus,
        apBonusEnabled,
      }).rating;
      singleGain = Math.max(0, targetRating - currentRating);

      const sheetKey = sheet?.key || rec.key;
      const alreadyIn = isB15 ? inB15Keys.has(sheetKey) : inB35Keys.has(sheetKey);
      const floor = isB15 ? b15Floor : b35Floor;
      if (alreadyIn) {
        b50Gain = singleGain;
      } else if (targetRating > floor) {
        b50Gain = targetRating - floor;
      }
    }

    const item = {
      key: sheet?.key || rec.key,
      songId: sheet?.songId || rec.songId,
      title: sheet?.songTitle || rec.songId,
      type: rec.type,
      difficulty: rec.difficulty,
      level: sheet?.level || '',
      constant,
      version,
      bucket,
      achievement: acc,
      playCount: rec.playCount ?? null,
      targetAchievement,
      targetRank,
      gap,
      currentRating,
      targetRating,
      singleGain,
      b50Gain,
    };

    if (targetAchievement === 100.5) near1005.push(item);
    else near1000.push(item);
  }

  const sortNear = (a, b) => {
    if (b.b50Gain !== a.b50Gain) return b.b50Gain - a.b50Gain;
    if (a.gap !== b.gap) return a.gap - b.gap;
    return (b.constant || 0) - (a.constant || 0);
  };

  near1005.sort(sortNear);
  near1000.sort(sortNear);

  return {
    near1005,
    near1000,
    all: [...near1005, ...near1000].sort(sortNear),
  };
}

/**
 * 計算達到指定達成率時，要超過地板分（>= floor + 1）所需的最低譜面定數
 */
export function findMinConstantToGain(floorRating, targetAchievement) {
  const goalRating = Math.max(1, Math.floor(Number(floorRating) || 0) + 1);
  const { rank, factor } = getRankInfo(targetAchievement);

  for (let intC = 10; intC <= 150; intC += 1) {
    const constant = intC / 10;
    const calc = calculateSingleRating({
      constant,
      achievement: targetAchievement,
      fcStatus: '',
      apBonusEnabled: false,
    });
    if (calc.rating >= goalRating) {
      return {
        targetAchievement,
        targetRank: rank,
        factor,
        floorRating,
        goalRating,
        feasible: true,
        minConstant: constant,
        ratingAtMin: calc.rating,
        gainOverFloor: calc.rating - floorRating,
      };
    }
  }

  return {
    targetAchievement,
    targetRank: rank,
    factor,
    floorRating,
    goalRating,
    feasible: false,
    minConstant: null,
    ratingAtMin: null,
    gainOverFloor: 0,
  };
}

/**
 * 5. B50 推分建議：計算 B35 與 B15 分別在 100.5%、100%、99.5%、99% 時
 *    需要多高的定數才能加分，並提供曲庫內對應區間之推薦候選曲目。
 */
export function analyzePushRecommendations({
  b50,
  recordsByKey = new Map(),
  dataset = null,
  region = 'intl',
} = {}) {
  const b15VersionSet = new Set(b50?.b15Versions || []);

  const pickRecommendedCharts = (isB15, minConstant, targetAchievement) => {
    if (!dataset || minConstant === null) return [];
    const maxConstant = Math.min(15.0, Math.round((minConstant + 0.3) * 10) / 10);
    const candidates = [];

    for (const song of dataset.songs) {
      for (const sheet of song.sheets) {
        if (sheet.isUtage || !sheet.regions[region]) continue;
        const ver = getSheetVersionForRegion(sheet, region);
        const sheetIsB15 = b15VersionSet.has(ver);
        if (sheetIsB15 !== isB15) continue;

        const c = getSheetConstantForRegion(sheet, region);
        if (c < minConstant || c > maxConstant) continue;

        const existing = recordsByKey.get(sheet.key);
        // 若已達該目標達成率則跳過，優先推薦尚未達標的譜面
        if (existing && existing.achievement >= targetAchievement) continue;

        candidates.push({
          key: sheet.key,
          title: sheet.songTitle,
          type: sheet.type,
          difficulty: sheet.difficulty,
          constant: c,
          version: ver,
          currentAcc: existing ? existing.achievement : null,
        });
      }
    }

    // 優先挑已有紀錄且接近目標、定數最貼近 minConstant 的譜面
    candidates.sort((a, b) => {
      const aHas = a.currentAcc !== null ? 1 : 0;
      const bHas = b.currentAcc !== null ? 1 : 0;
      if (bHas !== aHas) return bHas - aHas;
      if (aHas && bHas && b.currentAcc !== a.currentAcc) return b.currentAcc - a.currentAcc;
      if (a.constant !== b.constant) return a.constant - b.constant;
      return a.title.localeCompare(b.title, 'ja');
    });

    return candidates.slice(0, 4);
  };

  const buildBucketPlan = (bucketLabel, isB15, floorRating, currentCount, maxCount) => {
    const tiers = PUSH_TARGET_TIERS.map((tier) => {
      const result = findMinConstantToGain(floorRating, tier.achievement);
      return {
        ...result,
        recommendedCharts: result.feasible
          ? pickRecommendedCharts(isB15, result.minConstant, tier.achievement)
          : [],
      };
    });

    return {
      bucket: bucketLabel,
      floorRating,
      currentCount,
      maxCount,
      isFull: currentCount >= maxCount,
      tiers,
    };
  };

  return {
    b35: buildBucketPlan('B35 舊版本', false, b50?.b35Floor || 0, b50?.b35?.length || 0, 35),
    b15: buildBucketPlan('B15 現行版本', true, b50?.b15Floor || 0, b50?.b15?.length || 0, 15),
  };
}
