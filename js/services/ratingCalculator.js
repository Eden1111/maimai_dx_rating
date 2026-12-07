import {
  getB15VersionsForRegion,
  getSheetConstantForRegion,
  getSheetVersionForRegion,
  makeSheetKey,
} from './dxdataService.js';

export const FC_STATUS_OPTIONS = Object.freeze([
  { value: '', label: '無' },
  { value: 'fc', label: 'FC' },
  { value: 'fc+', label: 'FC+' },
  { value: 'ap', label: 'AP' },
  { value: 'ap+', label: 'AP+' },
]);

/**
 * maimai DX 標準 Rating 階級係數表（現行 PRiSM / BUDDiES PLUS 規則）
 * 依達成率由高到低比對。
 */
export const RATING_COEFFICIENTS = Object.freeze([
  { min: 100.5, rank: 'SSS+', factor: 22.4 },
  { min: 100.4999, rank: 'SSS', factor: 22.2 },
  { min: 100.0, rank: 'SSS', factor: 21.6 },
  { min: 99.9999, rank: 'SS+', factor: 21.4 },
  { min: 99.5, rank: 'SS+', factor: 21.1 },
  { min: 99.0, rank: 'SS', factor: 20.8 },
  { min: 98.9999, rank: 'S+', factor: 20.6 },
  { min: 98.0, rank: 'S+', factor: 20.3 },
  { min: 97.0, rank: 'S', factor: 20.0 },
  { min: 96.9999, rank: 'AAA', factor: 17.6 },
  { min: 94.0, rank: 'AAA', factor: 16.8 },
  { min: 90.0, rank: 'AA', factor: 15.2 },
  { min: 80.0, rank: 'A', factor: 13.6 },
  { min: 79.9999, rank: 'BBB', factor: 12.8 },
  { min: 75.0, rank: 'BBB', factor: 12.0 },
  { min: 70.0, rank: 'BB', factor: 11.2 },
  { min: 60.0, rank: 'B', factor: 9.6 },
  { min: 50.0, rank: 'C', factor: 8.0 },
  { min: 40.0, rank: 'D', factor: 6.4 },
  { min: 30.0, rank: 'D', factor: 4.8 },
  { min: 20.0, rank: 'D', factor: 3.2 },
  { min: 10.0, rank: 'D', factor: 1.6 },
  { min: 0, rank: 'D', factor: 0 },
]);

export function normalizeFcStatus(status) {
  const lower = String(status || '').trim().toLowerCase();
  if (['fc', 'fc+', 'ap', 'ap+'].includes(lower)) return lower;
  return '';
}

export function getRankInfo(achievement) {
  const num = Number(achievement);
  if (!Number.isFinite(num) || num < 0) {
    return { rank: 'D', factor: 0 };
  }
  // 量化至小數點後四位避免浮點比較誤差（如 100.4999）
  const rounded = Math.round(num * 10000) / 10000;
  for (const row of RATING_COEFFICIENTS) {
    if (rounded >= row.min) {
      return { rank: row.rank, factor: row.factor };
    }
  }
  return { rank: 'D', factor: 0 };
}

/**
 * 計算單曲 Rating
 * 公式：floor(定數 × min(達成率, 100.5%) / 100 × 係數) + (AP/AP+ 額外 +1)
 */
export function calculateSingleRating({
  constant,
  achievement,
  fcStatus = '',
  apBonusEnabled = true,
}) {
  const constNum = Number(constant);
  const accNum = Number(achievement);

  if (!Number.isFinite(constNum) || constNum <= 0 || !Number.isFinite(accNum) || accNum < 0) {
    return {
      rating: 0,
      baseRating: 0,
      apBonus: 0,
      rank: 'D',
      factor: 0,
      cappedAchievement: 0,
    };
  }

  const clampedAcc = Math.min(101, Math.max(0, Math.round(accNum * 10000) / 10000));
  const cappedAchievement = Math.min(clampedAcc, 100.5);
  const { rank, factor } = getRankInfo(clampedAcc);

  // 使用整數運算避免 IEEE-754 浮點誤差
  const intConstant = Math.round(constNum * 10);
  const intAcc = Math.round(cappedAchievement * 10000);
  const intFactor = Math.round(factor * 10);
  const baseRating = Math.floor((intConstant * intAcc * intFactor) / 1e8);

  const normalizedFc = normalizeFcStatus(fcStatus);
  const isAp = normalizedFc === 'ap' || normalizedFc === 'ap+';
  const apBonus = apBonusEnabled && isAp && baseRating > 0 ? 1 : 0;

  return {
    rating: baseRating + apBonus,
    baseRating,
    apBonus,
    rank,
    factor,
    cappedAchievement,
  };
}

/**
 * 依據目前區域與現行版本規則，將個人成績自動分類為 B35（舊版）與 B15（現行版）並計算總分。
 * 宴會場（utage）譜面一律排除於 B50 計算之外。
 */
export function computeB50({
  records,
  dataset,
  region = 'intl',
  currentVersionOverride = '',
  b15VersionScope = 'current-and-prev',
  apBonusEnabled = true,
}) {
  const { autoCurrentVersion, currentVersion, previousVersion, newerVersions, b15Versions } =
    getB15VersionsForRegion(dataset, region, {
      currentVersionOverride,
      scope: b15VersionScope,
    });
  const b15VersionSet = new Set(b15Versions);

  const oldPool = [];
  const newPool = [];
  const unmatched = [];
  let excludedUtageCount = 0;

  for (const record of records || []) {
    if (!record) continue;
    const key = record.key || makeSheetKey(record.songId, record.type, record.difficulty);
    let sheet = dataset?.sheetByKey?.get(key) || null;
    if (!sheet && dataset?.sheetByTitleLookup) {
      sheet = dataset.sheetByTitleLookup.get(key) || null;
    }

    if (!sheet) {
      unmatched.push(record);
      continue;
    }

    // 宴會場不計入 B50
    if (sheet.isUtage) {
      excludedUtageCount += 1;
      continue;
    }

    const sheetVersion = getSheetVersionForRegion(sheet, region);
    const sheetConstant = getSheetConstantForRegion(sheet, region);
    const calc = calculateSingleRating({
      constant: sheetConstant,
      achievement: record.achievement,
      fcStatus: record.fcStatus,
      apBonusEnabled,
    });

    const entry = {
      key: sheet.key,
      recordKey: record.key,
      songId: sheet.songId,
      title: sheet.songTitle,
      artist: sheet.artist,
      type: sheet.type,
      difficulty: sheet.difficulty,
      level: sheet.level,
      constant: sheetConstant,
      version: sheetVersion,
      achievement: record.achievement,
      fcStatus: normalizeFcStatus(record.fcStatus),
      playCount: typeof record.playCount === 'number' ? record.playCount : null,
      rank: calc.rank,
      factor: calc.factor,
      baseRating: calc.baseRating,
      apBonus: calc.apBonus,
      rating: calc.rating,
      isNewVersion: b15VersionSet.has(sheetVersion),
      updatedAt: record.updatedAt || '',
    };

    if (entry.isNewVersion) {
      newPool.push(entry);
    } else {
      oldPool.push(entry);
    }
  }

  const sortEntries = (a, b) => {
    if (b.rating !== a.rating) return b.rating - a.rating;
    if (b.constant !== a.constant) return b.constant - a.constant;
    if (b.achievement !== a.achievement) return b.achievement - a.achievement;
    return a.title.localeCompare(b.title, 'ja');
  };

  oldPool.sort(sortEntries);
  newPool.sort(sortEntries);

  const b35 = oldPool.slice(0, 35);
  const b35Overflow = oldPool.slice(35);
  const b15 = newPool.slice(0, 15);
  const b15Overflow = newPool.slice(15);

  const b35Total = b35.reduce((sum, item) => sum + item.rating, 0);
  const b15Total = b15.reduce((sum, item) => sum + item.rating, 0);
  const totalRating = b35Total + b15Total;

  return {
    region,
    autoCurrentVersion,
    currentVersion,
    previousVersion,
    newerVersions,
    b15VersionScope,
    b15Versions,
    apBonusEnabled,
    b35,
    b35Overflow,
    b15,
    b15Overflow,
    b35Total,
    b15Total,
    totalRating,
    b35Floor: b35.length >= 35 ? b35[b35.length - 1].rating : 0,
    b15Floor: b15.length >= 15 ? b15[b15.length - 1].rating : 0,
    unmatched,
    excludedUtageCount,
  };
}
