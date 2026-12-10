import {
  getB15VersionsForRegion,
  getSheetConstantForRegion,
  getSheetVersionForRegion,
  makeSheetKey,
} from './dxdataService.js';
import { normalizeForSearch } from '../utils/zhConverter.js';

export const FC_STATUS_OPTIONS = Object.freeze([
  { value: '', label: '無' },
  { value: 'fc', label: 'FC' },
  { value: 'fc+', label: 'FC+' },
  { value: 'ap', label: 'AP' },
  { value: 'ap+', label: 'AP+' },
]);

export const B50_FC_FILTER_OPTIONS = Object.freeze([
  { value: '', label: '全部成績（不限狀態）' },
  { value: 'fc-up', label: '僅 FC 以上（FC / FC+ / AP / AP+）' },
  { value: 'fc+-up', label: '僅 FC+ 以上（FC+ / AP / AP+）' },
  { value: 'ap-up', label: '僅 AP 以上（AP / AP+）' },
  { value: 'ap+-only', label: '僅 AP+' },
  { value: 'fc-only', label: '僅純 FC' },
  { value: 'ap-only', label: '僅純 AP' },
]);

const DIFF_DISPLAY = Object.freeze({
  basic: 'BASIC',
  advanced: 'ADVANCED',
  expert: 'EXPERT',
  master: 'MASTER',
  remaster: 'Re:MASTER',
});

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

export function normalizeFsStatus(status) {
  const lower = String(status || '').trim().toLowerCase();
  if (['fs', 'fs+', 'fdx', 'fdx+'].includes(lower)) return lower;
  if (lower === 'fsd') return 'fdx';
  if (lower === 'fsd+') return 'fdx+';
  return '';
}

export function computeDxStarsFromScore(dxScore, maxDxScore) {
  const score = Number(dxScore);
  const max = Number(maxDxScore);
  if (!Number.isFinite(score) || !Number.isFinite(max) || max <= 0 || score < 0) return null;
  const ratio = score / max;
  if (ratio >= 0.97) return 5;
  if (ratio >= 0.95) return 4;
  if (ratio >= 0.93) return 3;
  if (ratio >= 0.90) return 2;
  if (ratio >= 0.85) return 1;
  return 0;
}

export function matchesFcFilter(fcStatus, fcFilter) {
  if (!fcFilter) return true;
  const norm = normalizeFcStatus(fcStatus);
  switch (fcFilter) {
    case 'fc-up':
      return norm === 'fc' || norm === 'fc+' || norm === 'ap' || norm === 'ap+';
    case 'fc+-up':
      return norm === 'fc+' || norm === 'ap' || norm === 'ap+';
    case 'ap-up':
      return norm === 'ap' || norm === 'ap+';
    case 'ap+-only':
      return norm === 'ap+';
    case 'fc-only':
      return norm === 'fc';
    case 'ap-only':
      return norm === 'ap';
    default:
      return true;
  }
}

export function getRankInfo(achievement) {
  const num = Number(achievement);
  if (!Number.isFinite(num) || num < 0) {
    return { rank: 'D', factor: 0 };
  }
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
 * 將目前啟用中的條件篩選整理為易讀摘要文字（供介面與匯出 B50 圖片顯示）
 */
export function describeB50Filters(filters = {}) {
  if (!filters || typeof filters !== 'object') return '';
  const parts = [];

  if (filters.fcFilter) {
    const found = B50_FC_FILTER_OPTIONS.find((o) => o.value === filters.fcFilter);
    parts.push(found ? found.label.split('（')[0] : filters.fcFilter);
  }
  if (filters.keyword && String(filters.keyword).trim()) {
    parts.push(`關鍵字「${String(filters.keyword).trim()}」`);
  }
  if (filters.category) {
    parts.push(
      filters.category === '__FAVORITES__' ? '我的最愛' : `分類：${filters.category}`
    );
  }
  if (filters.chartType) {
    parts.push(`類型：${String(filters.chartType).toUpperCase()}`);
  }
  if (Array.isArray(filters.difficulties) && filters.difficulties.length > 0) {
    const labels = filters.difficulties.map((d) => DIFF_DISPLAY[d] || d.toUpperCase());
    parts.push(`難度：${labels.join(' / ')}`);
  }
  if (Array.isArray(filters.versions) && filters.versions.length > 0) {
    parts.push(`版本：${filters.versions.join(', ')}`);
  }
  if (filters.minConst !== '' && filters.minConst !== undefined && filters.minConst !== null ||
      filters.maxConst !== '' && filters.maxConst !== undefined && filters.maxConst !== null) {
    const minTxt = filters.minConst !== '' && filters.minConst !== undefined && filters.minConst !== null ? filters.minConst : '不限';
    const maxTxt = filters.maxConst !== '' && filters.maxConst !== undefined && filters.maxConst !== null ? filters.maxConst : '不限';
    parts.push(`定數：${minTxt}～${maxTxt}`);
  }
  if (filters.minBpm !== '' && filters.minBpm !== undefined && filters.minBpm !== null ||
      filters.maxBpm !== '' && filters.maxBpm !== undefined && filters.maxBpm !== null) {
    const minTxt = filters.minBpm !== '' && filters.minBpm !== undefined && filters.minBpm !== null ? filters.minBpm : '不限';
    const maxTxt = filters.maxBpm !== '' && filters.maxBpm !== undefined && filters.maxBpm !== null ? filters.maxBpm : '不限';
    parts.push(`BPM：${minTxt}～${maxTxt}`);
  }

  return parts.join('｜');
}

function recordMatchesCustomFilters({
  record,
  sheet,
  song,
  sheetVersion,
  sheetConstant,
  filters,
  normKeyword,
  favoritesStore,
  songMetaService,
}) {
  if (!filters) return true;

  // 1. FC / AP 狀態篩選
  if (filters.fcFilter && !matchesFcFilter(record.fcStatus, filters.fcFilter)) {
    return false;
  }

  // 2. 分類／我的最愛篩選
  if (filters.category) {
    if (filters.category === '__FAVORITES__') {
      const isFav =
        favoritesStore &&
        (favoritesStore.isSongFavorite(sheet.songId) || favoritesStore.isSheetFavorite(sheet.key));
      if (!isFav) return false;
    } else if (sheet.category !== filters.category) {
      return false;
    }
  }

  // 3. 譜面類型（DX / STD）
  if (filters.chartType && sheet.type !== filters.chartType) {
    return false;
  }

  // 4. 多選難度
  if (Array.isArray(filters.difficulties) && filters.difficulties.length > 0) {
    if (!filters.difficulties.includes(sheet.difficulty)) return false;
  }

  // 5. 多選版本
  if (Array.isArray(filters.versions) && filters.versions.length > 0) {
    if (!filters.versions.includes(sheetVersion)) return false;
  }

  // 6. 定數區間
  if (filters.minConst !== '' && filters.minConst !== undefined && filters.minConst !== null) {
    const minC = Number(filters.minConst);
    if (Number.isFinite(minC) && sheetConstant < minC) return false;
  }
  if (filters.maxConst !== '' && filters.maxConst !== undefined && filters.maxConst !== null) {
    const maxC = Number(filters.maxConst);
    if (Number.isFinite(maxC) && sheetConstant > maxC) return false;
  }

  // 7. BPM 區間
  if (filters.minBpm !== '' && filters.minBpm !== undefined && filters.minBpm !== null) {
    const minB = Number(filters.minBpm);
    if (Number.isFinite(minB) && (sheet.bpm === null || sheet.bpm < minB)) return false;
  }
  if (filters.maxBpm !== '' && filters.maxBpm !== undefined && filters.maxBpm !== null) {
    const maxB = Number(filters.maxBpm);
    if (Number.isFinite(maxB) && (sheet.bpm === null || sheet.bpm > maxB)) return false;
  }

  // 8. 關鍵字（支援繁簡與日文漢字互通：曲名／曲師／譜師／別名／譜面標籤）
  if (normKeyword) {
    const basicHit = normalizeForSearch(
      `${sheet.songTitle} ${sheet.artist} ${sheet.noteDesigner || ''}`
    ).includes(normKeyword);
    if (!basicHit) {
      const aliases = songMetaService && song ? songMetaService.getAllAliasesForSong(song) : [];
      const aliasHit = aliases.some((al) => normalizeForSearch(al).includes(normKeyword));
      const tags = songMetaService ? songMetaService.getAllTagsForSheet(sheet) : [];
      const tagHit = tags.some((tg) => normalizeForSearch(tg).includes(normKeyword));
      if (!aliasHit && !tagHit) return false;
    }
  }

  return true;
}

/**
 * 依據區域、現行版本規則與（可選）自訂篩選條件，計算 B50（支援標準 B35+B15 或合併 Best 50 模式）。
 * 宴會場（utage）譜面一律排除於 B50 計算之外。
 */
export function computeB50({
  records,
  dataset,
  region = 'intl',
  currentVersionOverride = '',
  b15VersionScope = 'current-and-prev',
  apBonusEnabled = true,
  filters = null,
  layoutMode = 'standard', // 'standard' (B35 + B15) | 'combined-50' (合併取前 50 首)
  favoritesStore = null,
  songMetaService = null,
}) {
  const { autoCurrentVersion, currentVersion, previousVersion, b15Versions } =
    getB15VersionsForRegion(dataset, region, {
      currentVersionOverride,
      scope: b15VersionScope,
    });
  const b15VersionSet = new Set(b15Versions);
  const filterSummary = describeB50Filters(filters);
  const isFiltered = Boolean(filterSummary);
  const normKeyword = filters?.keyword ? normalizeForSearch(filters.keyword) : '';

  const oldPool = [];
  const newPool = [];
  const allPool = [];
  const unmatched = [];
  let excludedUtageCount = 0;
  let filteredOutCount = 0;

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
    const song = dataset?.songById?.get(sheet.songId) || null;

    if (
      isFiltered &&
      !recordMatchesCustomFilters({
        record,
        sheet,
        song,
        sheetVersion,
        sheetConstant,
        filters,
        normKeyword,
        favoritesStore,
        songMetaService,
      })
    ) {
      filteredOutCount += 1;
      continue;
    }

    const calc = calculateSingleRating({
      constant: sheetConstant,
      achievement: record.achievement,
      fcStatus: record.fcStatus,
      apBonusEnabled,
    });

    const maxDxScore =
      sheet.noteCounts && Number(sheet.noteCounts.total) > 0
        ? Number(sheet.noteCounts.total) * 3
        : null;
    const resolvedDxStars =
      typeof record.dxStars === 'number' && record.dxStars >= 0 && record.dxStars <= 5
        ? record.dxStars
        : typeof record.dxScore === 'number' && maxDxScore
          ? computeDxStarsFromScore(record.dxScore, maxDxScore)
          : null;

    const entry = {
      key: sheet.key,
      recordKey: record.key,
      songId: sheet.songId,
      title: sheet.songTitle,
      artist: sheet.artist,
      imageName: sheet.imageName || song?.imageName || '',
      type: sheet.type,
      difficulty: sheet.difficulty,
      level: sheet.level,
      constant: sheetConstant,
      version: sheetVersion,
      achievement: record.achievement,
      fcStatus: normalizeFcStatus(record.fcStatus),
      fsStatus: normalizeFsStatus(record.fsStatus),
      dxScore: typeof record.dxScore === 'number' ? record.dxScore : null,
      dxStars: resolvedDxStars,
      playCount: typeof record.playCount === 'number' ? record.playCount : null,
      rank: calc.rank,
      factor: calc.factor,
      baseRating: calc.baseRating,
      apBonus: calc.apBonus,
      rating: calc.rating,
      isNewVersion: b15VersionSet.has(sheetVersion),
      updatedAt: record.updatedAt || '',
    };

    allPool.push(entry);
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
  allPool.sort(sortEntries);

  const b35 = oldPool.slice(0, 35);
  const b35Overflow = oldPool.slice(35);
  const b15 = newPool.slice(0, 15);
  const b15Overflow = newPool.slice(15);

  const combined50 = allPool.slice(0, 50);
  const combinedOverflow = allPool.slice(50);

  const b35Total = b35.reduce((sum, item) => sum + item.rating, 0);
  const b15Total = b15.reduce((sum, item) => sum + item.rating, 0);
  const combinedTotal = combined50.reduce((sum, item) => sum + item.rating, 0);

  const effectiveLayoutMode = layoutMode === 'combined-50' ? 'combined-50' : 'standard';
  const totalRating = effectiveLayoutMode === 'combined-50' ? combinedTotal : b35Total + b15Total;

  return {
    region,
    autoCurrentVersion,
    currentVersion,
    previousVersion,
    b15VersionScope,
    b15Versions,
    apBonusEnabled,
    layoutMode: effectiveLayoutMode,
    isFiltered,
    filterSummary,
    matchedRecordCount: allPool.length,
    filteredOutCount,
    b35,
    b35Overflow,
    b15,
    b15Overflow,
    b35Total,
    b15Total,
    combined50,
    combinedOverflow,
    combinedTotal,
    combinedFloor: combined50.length >= 50 ? combined50[combined50.length - 1].rating : 0,
    totalRating,
    b35Floor: b35.length >= 35 ? b35[b35.length - 1].rating : 0,
    b15Floor: b15.length >= 15 ? b15[b15.length - 1].rating : 0,
    unmatched,
    excludedUtageCount,
  };
}
