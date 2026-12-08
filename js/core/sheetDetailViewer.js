import { eventBus } from './eventBus.js';
import { dxdataService, makeSheetKey } from '../services/dxdataService.js';
import { settingsStore } from '../services/settingsStore.js';
import { songMetaService } from '../services/songMetaService.js';
import { SheetDetailModal } from '../../modules/songs/detailModal.js';

let sharedModal = null;
let listenersBound = false;

function ensureModal() {
  if (!sharedModal && typeof document !== 'undefined') {
    sharedModal = new SheetDetailModal(document.body);
  }
  if (!listenersBound && sharedModal) {
    listenersBound = true;
    eventBus.on('settings:changed', () => {
      const s = settingsStore.getAll();
      sharedModal?.refreshIfOpen({ region: s.region, apBonusEnabled: s.apBonusEnabled });
    });
    eventBus.on('scores:updated', () => sharedModal?.refreshIfOpen());
    eventBus.on('favorites:updated', () => sharedModal?.refreshIfOpen());
    eventBus.on('songmeta:updated', () => sharedModal?.refreshIfOpen());
  }
  return sharedModal;
}

/**
 * 依據譜面物件或譜面識別資訊開啟全站共用的譜面詳細資訊彈窗
 * @param {object} target - 可傳入完整 sheet 物件，或 { key, songId, type, difficulty }
 * @returns {boolean} 是否成功找到譜面並開啟
 */
export function openSheetDetail(target) {
  if (!target) return false;
  const dataset = dxdataService.getCachedDataset();
  if (!dataset) return false;

  let sheet = null;
  if (target.noteCounts !== undefined || target.regions) {
    sheet = target;
  } else {
    const key =
      target.key ||
      (target.songId && target.type && target.difficulty
        ? makeSheetKey(target.songId, target.type, target.difficulty)
        : '');
    if (key) {
      sheet = dataset.sheetByKey?.get(key) || dataset.sheetByTitleLookup?.get(key) || null;
    }
    if (!sheet && target.songId && target.type && target.difficulty) {
      const altKey = makeSheetKey(target.songId, target.type, target.difficulty);
      sheet = dataset.sheetByKey?.get(altKey) || dataset.sheetByTitleLookup?.get(altKey) || null;
    }
  }

  if (!sheet) return false;

  songMetaService.load();
  const modal = ensureModal();
  if (!modal) return false;

  const song = dataset.songById?.get(sheet.songId) || {
    songId: sheet.songId,
    title: sheet.songTitle,
    apiAliases: [],
  };
  const settings = settingsStore.getAll();

  modal.open(sheet, {
    song,
    region: settings.region,
    apBonusEnabled: settings.apBonusEnabled,
  });
  return true;
}

/**
 * 建立代表特定難度譜面的可點擊歌名按鈕元素（點擊即開啟譜面詳情視窗）
 */
export function createChartTitleButton({
  title,
  key = '',
  songId = '',
  type = '',
  difficulty = '',
  className = '',
}) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = className ? `wf-chart-title-btn ${className}` : 'wf-chart-title-btn';
  btn.textContent = title || songId || '-';
  btn.title = '點擊查看此譜面詳細資訊（曲師、譜師、物量扣分、評價 Rating、別名與標籤）';
  btn.addEventListener('click', (e) => {
    e.stopPropagation();
    openSheetDetail({ key, songId: songId || title, type, difficulty });
  });
  return btn;
}
