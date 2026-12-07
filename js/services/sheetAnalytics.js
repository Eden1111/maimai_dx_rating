import { calculateSingleRating } from './ratingCalculator.js';

/**
 * 譜面詳細分析服務：
 * 1. 各類 Note 數量、權重佔比、GREAT / GOOD / MISS 精確達成率扣分、BREAK 細項容錯、DX Score 星等門檻
 * 2. SSS+ 一路往下到 C 的各達成率評價對應 Rating 完整表
 */

export const RANK_MILESTONES = Object.freeze([
  { rank: 'SSS+', achievement: 100.5, factor: 22.4 },
  { rank: 'SSS', achievement: 100.0, factor: 21.6 },
  { rank: 'SS+', achievement: 99.5, factor: 21.1 },
  { rank: 'SS', achievement: 99.0, factor: 20.8 },
  { rank: 'S+', achievement: 98.0, factor: 20.3 },
  { rank: 'S', achievement: 97.0, factor: 20.0 },
  { rank: 'AAA', achievement: 94.0, factor: 16.8 },
  { rank: 'AA', achievement: 90.0, factor: 15.2 },
  { rank: 'A', achievement: 80.0, factor: 13.6 },
  { rank: 'BBB', achievement: 75.0, factor: 12.0 },
  { rank: 'BB', achievement: 70.0, factor: 11.2 },
  { rank: 'B', achievement: 60.0, factor: 9.6 },
  { rank: 'C', achievement: 50.0, factor: 8.0 },
]);

/**
 * 計算譜面各類 Note 的精確失分（達成率 %）與 DX Score 統計
 * maimai DX 計分規則：
 * - 基礎滿分 100.0000% 由 TAP(1)、HOLD(2)、SLIDE(3)、TOUCH(1)、BREAK(5) 加權組成
 * - 額外 1.0000% 由所有 BREAK 均分（每顆 BREAK 佔 1 / breakCount %）
 * - TAP / HOLD / SLIDE / TOUCH：GREAT 拿 80%（扣 20%）、GOOD 拿 50%（扣 50%）、MISS 拿 0%（扣 100%）
 * - BREAK：GREAT 分三段（2000/1500/1250 基礎拿 80%/60%/50%＋Bonus 拿 40%）、GOOD（1000 基礎拿 40%＋Bonus 拿 30%）、MISS（全扣）
 */
export function calculateNoteLossAnalysis(noteCounts) {
  if (!noteCounts || typeof noteCounts !== 'object') return null;

  const tap = Number(noteCounts.tap) || 0;
  const hold = Number(noteCounts.hold) || 0;
  const slide = Number(noteCounts.slide) || 0;
  const touch = Number(noteCounts.touch) || 0;
  const brk = Number(noteCounts.break) || 0;
  const totalNotes = Number(noteCounts.total) || tap + hold + slide + touch + brk;

  const totalBaseUnits = tap * 1 + hold * 2 + slide * 3 + touch * 1 + brk * 5;
  if (totalNotes <= 0 || totalBaseUnits <= 0) return null;

  const baseUnitPct = 100 / totalBaseUnits;
  const breakBonusPct = brk > 0 ? 1 / brk : 0;

  const rows = [
    {
      type: 'tap',
      label: 'TAP',
      count: tap,
      weight: 1,
      sharePct: tap * 1 * baseUnitPct,
      greatLoss: 0.2 * baseUnitPct,
      goodLoss: 0.5 * baseUnitPct,
      missLoss: 1.0 * baseUnitPct,
      note: '基礎權重 1（500 分）',
    },
    {
      type: 'hold',
      label: 'HOLD',
      count: hold,
      weight: 2,
      sharePct: hold * 2 * baseUnitPct,
      greatLoss: 0.4 * baseUnitPct,
      goodLoss: 1.0 * baseUnitPct,
      missLoss: 2.0 * baseUnitPct,
      note: '基礎權重 2（1000 分）',
    },
    {
      type: 'slide',
      label: 'SLIDE',
      count: slide,
      weight: 3,
      sharePct: slide * 3 * baseUnitPct,
      greatLoss: 0.6 * baseUnitPct,
      goodLoss: 1.5 * baseUnitPct,
      missLoss: 3.0 * baseUnitPct,
      note: '基礎權重 3（1500 分）',
    },
    {
      type: 'touch',
      label: 'TOUCH',
      count: touch,
      weight: 1,
      sharePct: touch * 1 * baseUnitPct,
      greatLoss: 0.2 * baseUnitPct,
      goodLoss: 0.5 * baseUnitPct,
      missLoss: 1.0 * baseUnitPct,
      note: '基礎權重 1（500 分，僅 DX 譜面）',
    },
    {
      type: 'break',
      label: 'BREAK',
      count: brk,
      weight: 5,
      sharePct: brk * 5 * baseUnitPct + (brk > 0 ? 1 : 0),
      // 主表顯示 BREAK GREAT(2000/高) ~ (1250/低) 範圍，另有下方完整 8 段細表
      greatLoss: brk > 0 ? 1.0 * baseUnitPct + 0.6 * breakBonusPct : 0,
      greatLossMid: brk > 0 ? 2.0 * baseUnitPct + 0.6 * breakBonusPct : 0,
      greatLossLow: brk > 0 ? 2.5 * baseUnitPct + 0.6 * breakBonusPct : 0,
      goodLoss: brk > 0 ? 3.0 * baseUnitPct + 0.7 * breakBonusPct : 0,
      missLoss: brk > 0 ? 5.0 * baseUnitPct + 1.0 * breakBonusPct : 0,
      note: '基礎權重 5（2500 分）＋ 1.0000% 額外獎勵均分',
    },
  ];

  const breakJudgments =
    brk > 0
      ? [
          {
            label: 'CRITICAL PERFECT (2600)',
            baseLoss: 0,
            bonusLoss: 0,
            totalLoss: 0,
          },
          {
            label: 'PERFECT 高 (2550)',
            baseLoss: 0,
            bonusLoss: 0.25 * breakBonusPct,
            totalLoss: 0.25 * breakBonusPct,
          },
          {
            label: 'PERFECT 低 (2500)',
            baseLoss: 0,
            bonusLoss: 0.5 * breakBonusPct,
            totalLoss: 0.5 * breakBonusPct,
          },
          {
            label: 'GREAT 高 (2000)',
            baseLoss: 1.0 * baseUnitPct,
            bonusLoss: 0.6 * breakBonusPct,
            totalLoss: 1.0 * baseUnitPct + 0.6 * breakBonusPct,
          },
          {
            label: 'GREAT 中 (1500)',
            baseLoss: 2.0 * baseUnitPct,
            bonusLoss: 0.6 * breakBonusPct,
            totalLoss: 2.0 * baseUnitPct + 0.6 * breakBonusPct,
          },
          {
            label: 'GREAT 低 (1250)',
            baseLoss: 2.5 * baseUnitPct,
            bonusLoss: 0.6 * breakBonusPct,
            totalLoss: 2.5 * baseUnitPct + 0.6 * breakBonusPct,
          },
          {
            label: 'GOOD (1000)',
            baseLoss: 3.0 * baseUnitPct,
            bonusLoss: 0.7 * breakBonusPct,
            totalLoss: 3.0 * baseUnitPct + 0.7 * breakBonusPct,
          },
          {
            label: 'MISS (0)',
            baseLoss: 5.0 * baseUnitPct,
            bonusLoss: 1.0 * breakBonusPct,
            totalLoss: 5.0 * baseUnitPct + 1.0 * breakBonusPct,
          },
        ]
      : [];

  const maxDxScore = totalNotes * 3;
  const dxStars = [
    { stars: 1, ratio: 0.85, label: '★1 (85%)', score: Math.ceil(maxDxScore * 0.85) },
    { stars: 2, ratio: 0.9, label: '★2 (90%)', score: Math.ceil(maxDxScore * 0.9) },
    { stars: 3, ratio: 0.93, label: '★3 (93%)', score: Math.ceil(maxDxScore * 0.93) },
    { stars: 4, ratio: 0.95, label: '★4 (95%)', score: Math.ceil(maxDxScore * 0.95) },
    { stars: 5, ratio: 0.97, label: '★5 (97%)', score: Math.ceil(maxDxScore * 0.97) },
  ];

  // 1.0000% 容錯約等同多少顆 TAP GREAT / TAP MISS
  const tapGreatPer1Pct = 1 / (0.2 * baseUnitPct);
  const tapMissPer1Pct = 1 / baseUnitPct;

  return {
    totalNotes,
    totalBaseUnits,
    baseUnitPct,
    breakBonusPct,
    maxDxScore,
    dxStars,
    tapGreatPer1Pct,
    tapMissPer1Pct,
    rows,
    breakJudgments,
  };
}

/**
 * 計算指定定數從 SSS+ 一路往下至 C 各評價門檻對應的 Rating
 */
export function calculateRankRatingTable(constant, { apBonusEnabled = true } = {}) {
  const constNum = Number(constant);
  if (!Number.isFinite(constNum) || constNum <= 0) return [];

  return RANK_MILESTONES.map((m) => {
    const normal = calculateSingleRating({
      constant: constNum,
      achievement: m.achievement,
      fcStatus: '',
      apBonusEnabled,
    });
    const ap =
      m.achievement >= 100.0
        ? calculateSingleRating({
            constant: constNum,
            achievement: m.achievement,
            fcStatus: 'ap',
            apBonusEnabled,
          })
        : null;

    return {
      rank: m.rank,
      achievement: m.achievement,
      factor: m.factor,
      rating: normal.rating,
      apRating: ap ? ap.rating : null,
    };
  });
}
