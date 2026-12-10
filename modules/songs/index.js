import { SITE_CONFIG } from '../../js/config/siteConfig.js';
import {
  dxdataService,
  getAvailableVersionsForRegion,
  getRegularCategoriesForRegion,
  getSheetVersionForRegion,
  getUtagePrefixesForRegion,
} from '../../js/services/dxdataService.js';
import { settingsStore } from '../../js/services/settingsStore.js';
import { scoresStore } from '../../js/services/scoresStore.js';
import { favoritesStore } from '../../js/services/favoritesStore.js';
import { songMetaService } from '../../js/services/songMetaService.js';
import { normalizeForSearch } from '../../js/utils/zhConverter.js';
import { calculateSingleRating, FC_STATUS_OPTIONS } from '../../js/services/ratingCalculator.js';
import { getSongSorterById, getSongSorters } from './sorters.js';
import { SheetDetailModal } from './detailModal.js';
import {
  createChartPillGroup,
  createSongJacketEl,
  resolveImageName,
} from '../_shared/songJacket.js';

const UTAGE_MODE_VALUE = '__UTAGE__';
const FAVORITES_MODE_VALUE = '__FAVORITES__';

const DIFFICULTY_LABELS = Object.freeze({
  basic: 'BASIC',
  advanced: 'ADVANCED',
  expert: 'EXPERT',
  master: 'MASTER',
  remaster: 'Re:MASTER',
});

const TYPE_LABELS = Object.freeze({
  std: 'STD',
  dx: 'DX',
  utage: '宴會場',
});

const DIFFICULTY_ORDER = Object.freeze({
  basic: 1,
  advanced: 2,
  expert: 3,
  master: 4,
  remaster: 5,
});

function formatTimestamp(ms) {
  if (!ms) return '-';
  try {
    return new Date(ms).toLocaleString('zh-TW', { hour12: false });
  } catch {
    return '-';
  }
}

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

let activeCleanup = null;

export const songsModule = {
  id: 'songs',
  title: '曲庫查詢',
  route: '/songs',
  category: SITE_CONFIG.categories.LOOKUP,
  description:
    '多條件即時檢索曲庫（關鍵字／譜師、難度、版本、定數、BPM、宴會場前綴、我的最愛）、譜面詳情分析與快速記分。',
  status: 'active',
  showInNav: true,
  order: 10,

  mount(container, { eventBus }) {
    let isMounted = true;
    let dataset = dxdataService.getCachedDataset();
    const expandedSongIds = new Set();

    const filterState = {
      keyword: '',
      categoryMode: '', // '' = 全部一般分類, '__FAVORITES__' = 我的最愛, '__UTAGE__' = 宴會場, 其餘為一般分類名
      utagePrefix: '',
      chartType: '', // '' | 'dx' | 'std'
      difficulty: '', // '' | 'basic' | 'advanced' | 'expert' | 'master' | 'remaster'
      version: '',
      minConst: '',
      maxConst: '',
      minBpm: '',
      maxBpm: '',
      sortBy: 'constant-desc',
      page: 1,
    };

    const pageEl = createEl('div', 'wf-page');
    const detailModal = new SheetDetailModal(pageEl);

    // 點擊「加入成績／更新成績」後跳出的成績輸入視窗（原生 <dialog>）
    const scoreDialog = document.createElement('dialog');
    scoreDialog.className = 'wf-dialog wf-dialog-sm';
    scoreDialog.setAttribute('aria-label', '記錄譜面成績');
    scoreDialog.addEventListener('click', (e) => {
      if (e.target === scoreDialog) closeScoreDialog();
    });
    pageEl.appendChild(scoreDialog);

    function closeScoreDialog() {
      if (scoreDialog.open) {
        if (typeof scoreDialog.close === 'function') scoreDialog.close();
        else scoreDialog.removeAttribute('open');
      }
    }

    function openScoreDialog(song, sheet) {
      const settings = settingsStore.getAll();
      const existingScore = scoresStore.getByKey(sheet.key);
      const typeLabel = TYPE_LABELS[sheet.type] || sheet.type.toUpperCase();
      const diffLabel = DIFFICULTY_LABELS[sheet.difficulty] || sheet.difficulty.toUpperCase();

      scoreDialog.innerHTML = '';
      const body = createEl('div', 'wf-dialog-body');

      const dlgHeader = createEl('header', 'wf-dialog-header');
      const headerMain = createEl('div', 'wf-dialog-header-main');
      headerMain.append(
        createSongJacketEl({
          imageName: resolveImageName(song, dataset),
          title: song.title,
          size: 'md',
        })
      );
      const titleWrap = createEl('div', 'wf-dialog-title-wrap');
      titleWrap.append(
        createEl('h2', '', song.title),
        createChartPillGroup({
          type: sheet.type,
          difficulty: sheet.difficulty,
          constant: sheet.constant,
          level: sheet.level,
          isUtage: sheet.isUtage,
          utagePrefix: sheet.utagePrefix,
        })
      );
      headerMain.append(titleWrap);
      const closeBtn = createEl('button', 'wf-button wf-button-sm', '關閉 ✕');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', closeScoreDialog);
      dlgHeader.append(headerMain, closeBtn);

      const form = document.createElement('form');
      form.className = 'wf-section';

      const accField = createEl('label', 'wf-field');
      accField.append(createEl('span', 'wf-field-label', '達成率 %（0 ～ 101.0000）'));
      const accInput = document.createElement('input');
      accInput.type = 'number';
      accInput.step = '0.0001';
      accInput.min = '0';
      accInput.max = '101';
      accInput.required = true;
      accInput.placeholder = '例如 100.5000';
      accInput.className = 'wf-input';
      if (existingScore) accInput.value = existingScore.achievement.toFixed(4);
      accField.append(accInput);

      const fcField = createEl('label', 'wf-field');
      fcField.append(createEl('span', 'wf-field-label', 'FC / AP 狀態'));
      const fcSelect = document.createElement('select');
      fcSelect.className = 'wf-input';
      FC_STATUS_OPTIONS.forEach((opt) => {
        const optionEl = document.createElement('option');
        optionEl.value = opt.value;
        optionEl.textContent = opt.label;
        fcSelect.append(optionEl);
      });
      if (existingScore) fcSelect.value = existingScore.fcStatus;
      fcField.append(fcSelect);

      const playCountField = createEl('label', 'wf-field');
      playCountField.append(createEl('span', 'wf-field-label', '遊玩次數（選填）'));
      const playCountInput = document.createElement('input');
      playCountInput.type = 'number';
      playCountInput.step = '1';
      playCountInput.min = '0';
      playCountInput.placeholder = '例如 12';
      playCountInput.className = 'wf-input';
      if (existingScore && existingScore.playCount !== null && existingScore.playCount !== undefined) {
        playCountInput.value = String(existingScore.playCount);
      }
      playCountField.append(playCountInput);

      const previewEl = createEl('p', 'wf-meta wf-notice', '');
      const updatePreview = () => {
        const val = Number(accInput.value);
        if (accInput.value === '' || !Number.isFinite(val) || val < 0 || val > 101) {
          previewEl.textContent = '請輸入 0 ～ 101 之間的達成率以預覽 Rating。';
          return;
        }
        const calc = calculateSingleRating({
          constant: sheet.constant,
          achievement: val,
          fcStatus: fcSelect.value,
          apBonusEnabled: settings.apBonusEnabled,
        });
        previewEl.textContent = `預覽：${calc.rank}｜Rating ${calc.rating}${calc.apBonus ? '（含 AP+1）' : ''}`;
      };
      accInput.addEventListener('input', updatePreview);
      fcSelect.addEventListener('change', updatePreview);
      updatePreview();

      const actions = createEl('div', 'wf-actions');
      const saveBtn = createEl(
        'button',
        'wf-button',
        existingScore ? '儲存更新' : '確認加入成績'
      );
      saveBtn.type = 'submit';
      actions.append(saveBtn);

      if (existingScore) {
        const delBtn = createEl('button', 'wf-button', '刪除此筆成績');
        delBtn.type = 'button';
        delBtn.addEventListener('click', () => {
          scoresStore.remove(sheet.key);
          closeScoreDialog();
          showFeedback(`已移除「${song.title}」(${typeLabel} ${diffLabel}) 成績`);
        });
        actions.append(delBtn);
      }

      const cancelBtn = createEl('button', 'wf-button', '取消');
      cancelBtn.type = 'button';
      cancelBtn.addEventListener('click', closeScoreDialog);
      actions.append(cancelBtn);

      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const accVal = Number(accInput.value);
        if (!Number.isFinite(accVal) || accVal < 0 || accVal > 101) {
          previewEl.textContent = '達成率請輸入 0 ～ 101 之間的數值。';
          return;
        }
        const res = scoresStore.upsert({
          songId: sheet.songId,
          type: sheet.type,
          difficulty: sheet.difficulty,
          achievement: accVal,
          fcStatus: fcSelect.value,
          playCount: playCountInput.value !== '' ? Number.parseInt(playCountInput.value, 10) : null,
        });
        if (res.ok) {
          closeScoreDialog();
          showFeedback(
            `已儲存「${song.title}」(${typeLabel} ${diffLabel})：${accVal.toFixed(4)}%`
          );
        } else {
          previewEl.textContent = res.error || '儲存失敗';
        }
      });

      form.append(accField, fcField, playCountField, previewEl, actions);
      body.append(dlgHeader, form);
      scoreDialog.append(body);

      if (typeof scoreDialog.showModal === 'function') {
        scoreDialog.showModal();
      } else {
        scoreDialog.setAttribute('open', '');
      }
      accInput.focus();
    }

    // 頁首區
    const header = createEl('header', 'wf-section wf-page-header');
    const headerTop = createEl('div', 'wf-page-header-top');
    headerTop.append(
      createEl('span', 'wf-tag', SITE_CONFIG.categories.LOOKUP),
      Object.assign(createEl('a', 'wf-link', '← 返回首頁'), { href: '#/' })
    );
    header.append(
      headerTop,
      createEl('h1', '', '曲庫查詢'),
      createEl(
        'p',
        'wf-meta',
        '以歌曲為一列點擊展開譜面；點擊任一譜面可檢視物量扣分與評價 Rating 詳情，並支援歌曲／譜面愛心收藏。'
      )
    );

    // 曲庫狀態與區域列
    const statusSection = createEl('section', 'wf-section wf-panel');
    const statusRow = createEl('div', 'wf-toolbar');

    const statusInfo = createEl('div', 'wf-status-text');
    const sourceBadge = createEl('span', 'wf-tag', '載入曲庫中...');
    const statusDetail = createEl('span', 'wf-meta', '');
    statusInfo.append(sourceBadge, statusDetail);

    const statusControls = createEl('div', 'wf-inline-controls');

    const regionLabel = createEl('label', 'wf-inline-field');
    regionLabel.append(createEl('span', '', '區域：'));
    const regionSelect = document.createElement('select');
    regionSelect.className = 'wf-input';
    regionSelect.innerHTML = `
      <option value="intl">國際版 (INTL)</option>
      <option value="jp">日版 (JP)</option>
    `;
    regionLabel.append(regionSelect);

    const refreshBtn = createEl('button', 'wf-button', '重新抓取曲庫');
    refreshBtn.type = 'button';

    statusControls.append(regionLabel, refreshBtn);
    statusRow.append(statusInfo, statusControls);

    const statusWarning = createEl('p', 'wf-meta wf-notice', '');
    statusWarning.hidden = true;
    statusSection.append(statusRow, statusWarning);

    // 篩選條件表單區
    const filterSection = createEl('section', 'wf-section wf-panel');
    const filterGrid = createEl('div', 'wf-filter-grid');

    // 1. 關鍵字（曲名／曲師／譜師／別名／譜面標籤；支援繁簡與日文漢字互通）
    const kwField = createEl('label', 'wf-field');
    kwField.append(createEl('span', 'wf-field-label', '關鍵字（曲名／曲師／譜師／別名／標籤）'));
    const kwInput = document.createElement('input');
    kwInput.type = 'search';
    kwInput.className = 'wf-input';
    kwInput.placeholder = '支援繁簡與日文漢字搜尋（曲名、曲師、譜師、別名、標籤）...';
    kwField.append(kwInput);

    // 2. 分類／我的最愛／宴會場切換
    const catField = createEl('label', 'wf-field');
    catField.append(createEl('span', 'wf-field-label', '譜面分類（含我的最愛／宴會場）'));
    const catSelect = document.createElement('select');
    catSelect.className = 'wf-input';
    catField.append(catSelect);

    // 3. 宴會場前綴（僅選擇宴會場分類時顯示）
    const utageField = createEl('label', 'wf-field');
    utageField.append(createEl('span', 'wf-field-label', '宴會場前綴（狂、協、習、音等）'));
    const utagePrefixSelect = document.createElement('select');
    utagePrefixSelect.className = 'wf-input';
    utageField.append(utagePrefixSelect);
    utageField.hidden = true;
    utagePrefixSelect.disabled = true;

    // 4. 譜面類型（一般模式）
    const typeField = createEl('label', 'wf-field');
    typeField.append(createEl('span', 'wf-field-label', '譜面類型'));
    const typeSelect = document.createElement('select');
    typeSelect.className = 'wf-input';
    typeSelect.innerHTML = `
      <option value="">全部類型（DX / STD）</option>
      <option value="dx">DX 譜面</option>
      <option value="std">標準 (STD) 譜面</option>
    `;
    typeField.append(typeSelect);

    // 5. 難度（一般模式）
    const diffField = createEl('label', 'wf-field');
    diffField.append(createEl('span', 'wf-field-label', '難度'));
    const diffSelect = document.createElement('select');
    diffSelect.className = 'wf-input';
    diffSelect.innerHTML = `
      <option value="">全部難度</option>
      <option value="basic">BASIC</option>
      <option value="advanced">ADVANCED</option>
      <option value="expert">EXPERT</option>
      <option value="master">MASTER</option>
      <option value="remaster">Re:MASTER</option>
    `;
    diffField.append(diffSelect);

    // 6. 版本
    const verField = createEl('label', 'wf-field');
    verField.append(createEl('span', 'wf-field-label', '收錄版本'));
    const verSelect = document.createElement('select');
    verSelect.className = 'wf-input';
    verField.append(verSelect);

    // 7. 定數區間（宴會場分類時隱藏）
    const constField = createEl('div', 'wf-field');
    constField.append(createEl('span', 'wf-field-label', '定數區間（最低 ～ 最高）'));
    const constRange = createEl('div', 'wf-range-row');
    const minConstInput = document.createElement('input');
    minConstInput.type = 'number';
    minConstInput.step = '0.1';
    minConstInput.min = '1';
    minConstInput.max = '15.5';
    minConstInput.placeholder = '最低';
    minConstInput.className = 'wf-input';
    const maxConstInput = document.createElement('input');
    maxConstInput.type = 'number';
    maxConstInput.step = '0.1';
    maxConstInput.min = '1';
    maxConstInput.max = '15.5';
    maxConstInput.placeholder = '最高';
    maxConstInput.className = 'wf-input';
    constRange.append(minConstInput, createEl('span', '', '～'), maxConstInput);
    constField.append(constRange);

    // 8. BPM 區間（緊鄰定數區間旁邊）
    const bpmField = createEl('div', 'wf-field');
    bpmField.append(createEl('span', 'wf-field-label', 'BPM 區間（最低 ～ 最高）'));
    const bpmRange = createEl('div', 'wf-range-row');
    const minBpmInput = document.createElement('input');
    minBpmInput.type = 'number';
    minBpmInput.step = '1';
    minBpmInput.min = '1';
    minBpmInput.max = '999';
    minBpmInput.placeholder = '最低';
    minBpmInput.className = 'wf-input';
    const maxBpmInput = document.createElement('input');
    maxBpmInput.type = 'number';
    maxBpmInput.step = '1';
    maxBpmInput.min = '1';
    maxBpmInput.max = '999';
    maxBpmInput.placeholder = '最高';
    maxBpmInput.className = 'wf-input';
    bpmRange.append(minBpmInput, createEl('span', '', '～'), maxBpmInput);
    bpmField.append(bpmRange);

    // 9. 排序方式（從 sorters.js 動態生成，含定數與 BPM 排序）
    const sortField = createEl('label', 'wf-field');
    sortField.append(createEl('span', 'wf-field-label', '排序方式'));
    const sortSelect = document.createElement('select');
    sortSelect.className = 'wf-input';
    getSongSorters().forEach((sorter) => {
      const opt = document.createElement('option');
      opt.value = sorter.id;
      opt.textContent = sorter.label;
      sortSelect.append(opt);
    });
    sortField.append(sortSelect);

    filterGrid.append(
      kwField,
      catField,
      utageField,
      typeField,
      diffField,
      verField,
      constField,
      bpmField,
      sortField
    );

    // 篩選底部工具列（每頁歌曲數 + 重設）
    const filterFooter = createEl('div', 'wf-toolbar');
    const pageSizeWrap = createEl('label', 'wf-inline-field');
    pageSizeWrap.append(createEl('span', '', '每頁歌曲數（5～100）：'));
    const pageSizeInput = document.createElement('input');
    pageSizeInput.type = 'number';
    pageSizeInput.min = '5';
    pageSizeInput.max = '100';
    pageSizeInput.step = '1';
    pageSizeInput.className = 'wf-input wf-input-sm';
    pageSizeInput.value = String(settingsStore.getAll().pageSize);
    pageSizeWrap.append(pageSizeInput);

    const resetBtn = createEl('button', 'wf-button', '重設篩選條件');
    resetBtn.type = 'button';
    filterFooter.append(pageSizeWrap, resetBtn);

    filterSection.append(filterGrid, filterFooter);

    // 結果摘要與操作回饋列
    const summaryBar = createEl('div', 'wf-toolbar');
    const resultSummary = createEl('p', 'wf-meta', '正在載入曲庫...');
    const feedbackMsg = createEl('p', 'wf-meta wf-feedback', '');
    summaryBar.append(resultSummary, feedbackMsg);

    // 歌曲列表區
    const listContainer = createEl('section', 'wf-section wf-song-list');

    // 分頁控制列
    const paginationBar = createEl('div', 'wf-pagination');

    pageEl.append(header, statusSection, filterSection, summaryBar, listContainer, paginationBar);
    container.appendChild(pageEl);

    function showFeedback(text) {
      feedbackMsg.textContent = text;
    }

    function syncRegionAndDropdowns() {
      const settings = settingsStore.getAll();
      regionSelect.value = settings.region;
      pageSizeInput.value = String(settings.pageSize);

      if (!dataset) return;

      const regionNote =
        settings.regionSource === 'auto-ip'
          ? `（IP 偵測預設：${settings.region.toUpperCase()}）`
          : settings.regionSource === 'manual'
            ? `（手動選擇：${settings.region.toUpperCase()}）`
            : `（預設：${settings.region.toUpperCase()}）`;

      sourceBadge.textContent = dataset.meta.sourceLabel || '曲庫已載入';
      statusDetail.textContent = `共 ${dataset.songs.length} 首曲目｜更新時間：${formatTimestamp(dataset.meta.updatedAt)} ${regionNote}`;

      if (dataset.meta.warning) {
        statusWarning.textContent = dataset.meta.warning;
        statusWarning.hidden = false;
      } else {
        statusWarning.hidden = true;
      }

      // 分類選單（一般分類 + 我的最愛 + 宴會場專區）
      const prevCat = filterState.categoryMode;
      const regularCategories = getRegularCategoriesForRegion(dataset, settings.region);
      const favCounts = favoritesStore.getCounts();
      catSelect.innerHTML = '';

      const allOpt = document.createElement('option');
      allOpt.value = '';
      allOpt.textContent = '全部一般曲目（隱藏宴會場）';
      catSelect.append(allOpt);

      const favOpt = document.createElement('option');
      favOpt.value = FAVORITES_MODE_VALUE;
      favOpt.textContent = `【專屬分類】我的最愛（♥ ${favCounts.songs} 曲 / ${favCounts.sheets} 譜面）`;
      catSelect.append(favOpt);

      regularCategories.forEach((cat) => {
        const opt = document.createElement('option');
        opt.value = cat;
        opt.textContent = cat;
        catSelect.append(opt);
      });

      const utageOpt = document.createElement('option');
      utageOpt.value = UTAGE_MODE_VALUE;
      utageOpt.textContent = '【專屬分類】宴會場（UTAGE）';
      catSelect.append(utageOpt);

      if ([...catSelect.options].some((o) => o.value === prevCat)) {
        catSelect.value = prevCat;
      } else {
        filterState.categoryMode = '';
        catSelect.value = '';
      }

      // 宴會場前綴選單
      const prevPrefix = filterState.utagePrefix;
      const prefixes = getUtagePrefixesForRegion(dataset, settings.region);
      utagePrefixSelect.innerHTML = '';
      const allPrefixOpt = document.createElement('option');
      allPrefixOpt.value = '';
      allPrefixOpt.textContent = `全部宴會場前綴（${prefixes.length} 種）`;
      utagePrefixSelect.append(allPrefixOpt);
      prefixes.forEach((prefix) => {
        const opt = document.createElement('option');
        opt.value = prefix;
        opt.textContent = `[${prefix}]`;
        utagePrefixSelect.append(opt);
      });
      if ([...utagePrefixSelect.options].some((o) => o.value === prevPrefix)) {
        utagePrefixSelect.value = prevPrefix;
      } else {
        filterState.utagePrefix = '';
        utagePrefixSelect.value = '';
      }

      // 版本選單
      const prevVer = filterState.version;
      const versions = getAvailableVersionsForRegion(dataset, settings.region);
      verSelect.innerHTML = '';
      const allVerOpt = document.createElement('option');
      allVerOpt.value = '';
      allVerOpt.textContent = '全部版本';
      verSelect.append(allVerOpt);
      versions.forEach((ver) => {
        const opt = document.createElement('option');
        opt.value = ver;
        opt.textContent = ver;
        verSelect.append(opt);
      });
      if ([...verSelect.options].some((o) => o.value === prevVer)) {
        verSelect.value = prevVer;
      } else {
        filterState.version = '';
        verSelect.value = '';
      }

      syncUtageModeVisibility();
    }

    function syncUtageModeVisibility() {
      const isUtageMode = filterState.categoryMode === UTAGE_MODE_VALUE;
      utageField.hidden = !isUtageMode;
      utagePrefixSelect.disabled = !isUtageMode;
      typeField.hidden = isUtageMode;
      diffField.hidden = isUtageMode;
      // 選擇宴會場分類後隱藏定數區間欄位
      constField.hidden = isUtageMode;
      minConstInput.disabled = isUtageMode;
      maxConstInput.disabled = isUtageMode;
    }

    function computeFilteredSongs() {
      if (!dataset) return [];
      const settings = settingsStore.getAll();
      const region = settings.region;
      const isUtageMode = filterState.categoryMode === UTAGE_MODE_VALUE;
      const isFavoritesMode = filterState.categoryMode === FAVORITES_MODE_VALUE;
      const normKeyword = normalizeForSearch(filterState.keyword);

      const minConst =
        !isUtageMode && filterState.minConst !== '' ? Number(filterState.minConst) : null;
      const maxConst =
        !isUtageMode && filterState.maxConst !== '' ? Number(filterState.maxConst) : null;
      const minBpm = filterState.minBpm !== '' ? Number(filterState.minBpm) : null;
      const maxBpm = filterState.maxBpm !== '' ? Number(filterState.maxBpm) : null;

      const results = [];

      for (const song of dataset.songs) {
        // BPM 區間篩選
        if (minBpm !== null && Number.isFinite(minBpm)) {
          if (song.bpm === null || song.bpm < minBpm) continue;
        }
        if (maxBpm !== null && Number.isFinite(maxBpm)) {
          if (song.bpm === null || song.bpm > maxBpm) continue;
        }

        // 一般分類篩選（非宴會場、非我的最愛）
        if (
          !isUtageMode &&
          !isFavoritesMode &&
          filterState.categoryMode &&
          song.category !== filterState.categoryMode
        ) {
          continue;
        }

        const songIsFav = favoritesStore.isSongFavorite(song.songId);
        const songAliases = normKeyword ? songMetaService.getAllAliasesForSong(song) : [];
        const songTextMatch =
          !normKeyword ||
          normalizeForSearch(`${song.title} ${song.artist}`).includes(normKeyword) ||
          songAliases.some((al) => normalizeForSearch(al).includes(normKeyword));

        const matchedSheets = [];
        for (const sheet of song.sheets) {
          if (!sheet.regions[region]) continue;

          // 關鍵字同步支援繁簡與日文漢字互通：曲名、曲師、別名、譜師與譜面標籤
          if (!songTextMatch) {
            const designerNorm = normalizeForSearch(sheet.noteDesigner || '');
            const sheetTags = songMetaService.getAllTagsForSheet(sheet);
            const tagMatched = sheetTags.some((tg) => normalizeForSearch(tg).includes(normKeyword));
            if (!designerNorm.includes(normKeyword) && !tagMatched) continue;
          }

          if (isFavoritesMode) {
            const sheetIsFav = favoritesStore.isSheetFavorite(sheet.key);
            if (!songIsFav && !sheetIsFav) continue;
            if (!sheet.isUtage) {
              if (filterState.chartType && sheet.type !== filterState.chartType) continue;
              if (filterState.difficulty && sheet.difficulty !== filterState.difficulty) continue;
            }
          } else if (isUtageMode) {
            if (!sheet.isUtage) continue;
            if (filterState.utagePrefix && sheet.utagePrefix !== filterState.utagePrefix) continue;
          } else {
            if (sheet.isUtage) continue;
            if (filterState.chartType && sheet.type !== filterState.chartType) continue;
            if (filterState.difficulty && sheet.difficulty !== filterState.difficulty) continue;
          }

          const sheetVersion = getSheetVersionForRegion(sheet, region);
          if (filterState.version && sheetVersion !== filterState.version) continue;

          if (!sheet.isUtage) {
            if (minConst !== null && Number.isFinite(minConst) && sheet.constant < minConst) {
              continue;
            }
            if (maxConst !== null && Number.isFinite(maxConst) && sheet.constant > maxConst) {
              continue;
            }
          } else if (
            (minConst !== null && Number.isFinite(minConst)) ||
            (maxConst !== null && Number.isFinite(maxConst))
          ) {
            // 若在我的最愛模式輸入定數區間，僅保留一般譜面比對定數
            continue;
          }

          matchedSheets.push(sheet);
        }

        if (matchedSheets.length === 0) continue;

        matchedSheets.sort((a, b) => {
          if (a.type !== b.type) return a.type === 'dx' ? -1 : 1;
          return (DIFFICULTY_ORDER[a.difficulty] || 99) - (DIFFICULTY_ORDER[b.difficulty] || 99);
        });

        let maxConstant = -Infinity;
        let minConstant = Infinity;
        let latestVersionRank = -1;

        for (const sh of matchedSheets) {
          if (sh.constant > maxConstant) maxConstant = sh.constant;
          if (sh.constant < minConstant) minConstant = sh.constant;
          const ver = getSheetVersionForRegion(sh, region);
          const rank = dataset.versionRank.get(ver) ?? -1;
          if (rank > latestVersionRank) latestVersionRank = rank;
        }

        results.push({
          song,
          sheets: matchedSheets,
          maxConstant,
          minConstant,
          latestVersionRank,
        });
      }

      const sorter = getSongSorterById(filterState.sortBy);
      results.sort((a, b) => sorter.compare(a, b));
      return results;
    }

    function renderSongList() {
      if (!dataset) {
        listContainer.innerHTML = '';
        listContainer.append(createEl('div', 'wf-placeholder-box', '曲庫載入中，請稍候...'));
        paginationBar.innerHTML = '';
        return;
      }

      const settings = settingsStore.getAll();
      const region = settings.region;
      const pageSize = settings.pageSize;
      const filtered = computeFilteredSongs();
      const totalSongs = filtered.length;
      const totalPages = Math.max(1, Math.ceil(totalSongs / pageSize));

      if (filterState.page > totalPages) filterState.page = totalPages;
      if (filterState.page < 1) filterState.page = 1;

      const startIdx = (filterState.page - 1) * pageSize;
      const pageItems = filtered.slice(startIdx, startIdx + pageSize);

      resultSummary.textContent = `符合條件：共 ${totalSongs} 首歌曲（第 ${filterState.page} / ${totalPages} 頁，每頁 ${pageSize} 首）`;

      listContainer.innerHTML = '';

      if (pageItems.length === 0) {
        const emptyText =
          filterState.categoryMode === FAVORITES_MODE_VALUE
            ? '目前我的最愛清單為空，或沒有符合目前篩選條件的收藏歌曲／譜面。點擊歌曲或譜面旁的「♡」即可加入我的最愛。'
            : '找不到符合條件的歌曲，請放寬篩選條件。';
        listContainer.append(createEl('div', 'wf-placeholder-box wf-dashed', emptyText));
        renderPagination(totalPages);
        return;
      }

      const frag = document.createDocumentFragment();

      pageItems.forEach(({ song, sheets, maxConstant }) => {
        const details = document.createElement('details');
        details.className = 'wf-song-item';
        if (expandedSongIds.has(song.songId)) {
          details.open = true;
        }
        details.addEventListener('toggle', () => {
          if (details.open) expandedSongIds.add(song.songId);
          else expandedSongIds.delete(song.songId);
        });

        const summary = document.createElement('summary');
        summary.className = 'wf-song-summary';

        // 歌曲左區：愛心收藏 + 歌名／曲師／BPM
        const leftGroup = createEl('div', 'wf-song-left');

        const isSongFav = favoritesStore.isSongFavorite(song.songId);
        const songFavBtn = createEl(
          'button',
          `wf-button wf-button-sm wf-fav-btn${isSongFav ? ' is-fav' : ''}`,
          isSongFav ? '♥' : '♡'
        );
        songFavBtn.type = 'button';
        songFavBtn.title = isSongFav ? '取消收藏此歌曲' : '收藏此歌曲至我的最愛';
        songFavBtn.setAttribute('aria-label', songFavBtn.title);
        songFavBtn.setAttribute('aria-pressed', String(isSongFav));
        songFavBtn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          const nowFav = favoritesStore.toggleSong(song.songId);
          showFeedback(
            nowFav ? `已將歌曲「${song.title}」加入我的最愛` : `已將歌曲「${song.title}」移出我的最愛`
          );
        });

        const jacketEl = createSongJacketEl({
          imageName: resolveImageName(song, dataset),
          title: song.title,
          size: 'md',
        });

        const titleWrap = createEl('div', 'wf-song-title-wrap');
        const bpmLabel = song.bpm !== null ? `BPM ${song.bpm}` : 'BPM -';
        titleWrap.append(
          createEl('strong', 'wf-song-title', song.title),
          createEl('span', 'wf-meta', `${song.artist || '未知曲師'}｜${bpmLabel}`)
        );

        leftGroup.append(songFavBtn, jacketEl, titleWrap);

        // 歌曲右區：分類、譜面摘要與收藏／記分計數
        const metaWrap = createEl('div', 'wf-song-meta-wrap');
        const catTag = createEl('span', 'wf-tag', song.category);

        const savedCount = sheets.filter((sh) => !sh.isUtage && scoresStore.getByKey(sh.key)).length;
        const favSheetCount = sheets.filter((sh) => favoritesStore.isSheetFavorite(sh.key)).length;
        const infoText =
          filterState.categoryMode === UTAGE_MODE_VALUE
            ? `前綴：${[...new Set(sheets.map((s) => `[${s.utagePrefix}]`))].join(' ')}｜${sheets.length} 張譜面`
            : `${sheets.length} 張譜面｜最高定數 ${maxConstant.toFixed(1)}${savedCount > 0 ? `｜已記分 ${savedCount}` : ''}${favSheetCount > 0 ? `｜♥ ${favSheetCount}` : ''}`;

        metaWrap.append(catTag, createEl('span', 'wf-meta', infoText));
        summary.append(leftGroup, metaWrap);
        details.append(summary);

        // 展開後的譜面清單
        const body = createEl('div', 'wf-song-sheets');

        sheets.forEach((sheet) => {
          const row = createEl('div', 'wf-sheet-row');
          const sheetVer = getSheetVersionForRegion(sheet, region);
          const existingScore = scoresStore.getByKey(sheet.key);
          const isSheetFav = favoritesStore.isSheetFavorite(sheet.key);

          const typeLabel = TYPE_LABELS[sheet.type] || sheet.type.toUpperCase();
          const diffLabel = sheet.isUtage
            ? `[${sheet.utagePrefix}] ${sheet.difficulty}`
            : DIFFICULTY_LABELS[sheet.difficulty] || sheet.difficulty.toUpperCase();

          const sheetLeft = createEl('div', 'wf-sheet-left');

          // 譜面愛心收藏按鈕
          const sheetFavBtn = createEl(
            'button',
            `wf-button wf-button-sm wf-fav-btn${isSheetFav ? ' is-fav' : ''}`,
            isSheetFav ? '♥' : '♡'
          );
          sheetFavBtn.type = 'button';
          sheetFavBtn.title = isSheetFav ? '取消收藏此譜面' : '收藏此譜面至我的最愛';
          sheetFavBtn.setAttribute('aria-label', sheetFavBtn.title);
          sheetFavBtn.setAttribute('aria-pressed', String(isSheetFav));
          sheetFavBtn.addEventListener('click', () => {
            const nowFav = favoritesStore.toggleSheet(sheet.key);
            showFeedback(
              nowFav
                ? `已將譜面「${song.title}」(${typeLabel} ${diffLabel}) 加入我的最愛`
                : `已將譜面「${song.title}」(${typeLabel} ${diffLabel}) 移出我的最愛`
            );
          });

          // 可點擊開啟譜面詳細資訊的譜面資訊區
          const openDetail = () => {
            const currentSettings = settingsStore.getAll();
            detailModal.open(sheet, {
              song,
              region: currentSettings.region,
              apBonusEnabled: currentSettings.apBonusEnabled,
            });
          };

          const info = createEl('div', 'wf-sheet-info wf-sheet-clickable');
          info.setAttribute('role', 'button');
          info.setAttribute('tabindex', '0');
          info.title = '點擊查看譜面詳細資訊（物量扣分、評價 Rating 對照）';
          info.addEventListener('click', openDetail);
          info.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              openDetail();
            }
          });

          info.append(
            createChartPillGroup({
              type: sheet.type,
              difficulty: sheet.difficulty,
              constant: sheet.constant,
              level: sheet.level,
              isUtage: sheet.isUtage,
              utagePrefix: sheet.utagePrefix,
            }),
            createEl('span', 'wf-meta', `Lv.${sheet.level || '-'}`),
            createEl('span', 'wf-meta', `譜師：${sheet.noteDesigner || '-'}`),
            createEl('span', 'wf-meta', `版本：${sheetVer || '-'}`)
          );

          const detailBtn = createEl('button', 'wf-button wf-button-sm', '詳情');
          detailBtn.type = 'button';
          detailBtn.addEventListener('click', openDetail);

          sheetLeft.append(sheetFavBtn, info, detailBtn);
          row.append(sheetLeft);

          if (sheet.isUtage) {
            row.append(createEl('span', 'wf-meta', '宴會場譜面不計入 B50'));
          } else {
            const scoreActions = createEl('div', 'wf-inline-controls');

            if (existingScore) {
              const calc = calculateSingleRating({
                constant: sheet.constant,
                achievement: existingScore.achievement,
                fcStatus: existingScore.fcStatus,
                apBonusEnabled: settings.apBonusEnabled,
              });
              const pcText =
                existingScore.playCount !== null && existingScore.playCount !== undefined
                  ? `｜遊玩 ${existingScore.playCount} 次`
                  : '';
              scoreActions.append(
                createEl(
                  'span',
                  'wf-meta wf-rating-badge',
                  `${existingScore.achievement.toFixed(4)}%｜${calc.rank} / Rt ${calc.rating}${pcText}`
                )
              );
            }

            const openScoreBtn = createEl(
              'button',
              'wf-button wf-button-sm',
              existingScore ? '更新成績' : '加入成績'
            );
            openScoreBtn.type = 'button';
            openScoreBtn.addEventListener('click', () => openScoreDialog(song, sheet));

            scoreActions.append(openScoreBtn);
            row.append(scoreActions);
          }

          body.append(row);
        });

        details.append(body);
        frag.append(details);
      });

      listContainer.append(frag);
      renderPagination(totalPages);
    }

    function renderPagination(totalPages) {
      paginationBar.innerHTML = '';
      if (totalPages <= 1) return;

      const prevBtn = createEl('button', 'wf-button', '上一頁');
      prevBtn.type = 'button';
      prevBtn.disabled = filterState.page <= 1;
      prevBtn.addEventListener('click', () => {
        filterState.page = Math.max(1, filterState.page - 1);
        renderSongList();
        window.scrollTo({ top: 0, behavior: 'auto' });
      });

      const pageText = createEl('span', 'wf-meta', `第 ${filterState.page} / ${totalPages} 頁`);

      const nextBtn = createEl('button', 'wf-button', '下一頁');
      nextBtn.type = 'button';
      nextBtn.disabled = filterState.page >= totalPages;
      nextBtn.addEventListener('click', () => {
        filterState.page = Math.min(totalPages, filterState.page + 1);
        renderSongList();
        window.scrollTo({ top: 0, behavior: 'auto' });
      });

      paginationBar.append(prevBtn, pageText, nextBtn);
    }

    async function loadDataset(forceRefresh = false) {
      refreshBtn.disabled = true;
      sourceBadge.textContent = forceRefresh ? '重新抓取曲庫中...' : '載入曲庫中...';
      try {
        const loaded = await dxdataService.load({ forceRefresh });
        if (!isMounted) return;
        dataset = loaded;
        syncRegionAndDropdowns();
        renderSongList();
        if (forceRefresh) {
          showFeedback(`曲庫已重新載入（來源：${loaded.meta.sourceLabel}）`);
        }
      } catch (error) {
        if (!isMounted) return;
        sourceBadge.textContent = '曲庫載入失敗';
        statusWarning.textContent = `錯誤：${error.message}`;
        statusWarning.hidden = false;
      } finally {
        if (isMounted) refreshBtn.disabled = false;
      }
    }

    regionSelect.addEventListener('change', () => {
      settingsStore.setRegion(regionSelect.value);
    });

    refreshBtn.addEventListener('click', () => {
      loadDataset(true);
    });

    kwInput.addEventListener('input', () => {
      filterState.keyword = kwInput.value;
      filterState.page = 1;
      renderSongList();
    });

    catSelect.addEventListener('change', () => {
      filterState.categoryMode = catSelect.value;
      filterState.utagePrefix = '';
      utagePrefixSelect.value = '';
      filterState.page = 1;
      syncUtageModeVisibility();
      renderSongList();
    });

    utagePrefixSelect.addEventListener('change', () => {
      filterState.utagePrefix = utagePrefixSelect.value;
      filterState.page = 1;
      renderSongList();
    });

    typeSelect.addEventListener('change', () => {
      filterState.chartType = typeSelect.value;
      filterState.page = 1;
      renderSongList();
    });

    diffSelect.addEventListener('change', () => {
      filterState.difficulty = diffSelect.value;
      filterState.page = 1;
      renderSongList();
    });

    verSelect.addEventListener('change', () => {
      filterState.version = verSelect.value;
      filterState.page = 1;
      renderSongList();
    });

    minConstInput.addEventListener('input', () => {
      filterState.minConst = minConstInput.value;
      filterState.page = 1;
      renderSongList();
    });

    maxConstInput.addEventListener('input', () => {
      filterState.maxConst = maxConstInput.value;
      filterState.page = 1;
      renderSongList();
    });

    minBpmInput.addEventListener('input', () => {
      filterState.minBpm = minBpmInput.value;
      filterState.page = 1;
      renderSongList();
    });

    maxBpmInput.addEventListener('input', () => {
      filterState.maxBpm = maxBpmInput.value;
      filterState.page = 1;
      renderSongList();
    });

    sortSelect.addEventListener('change', () => {
      filterState.sortBy = sortSelect.value;
      filterState.page = 1;
      renderSongList();
    });

    pageSizeInput.addEventListener('change', () => {
      settingsStore.setPageSize(pageSizeInput.value);
      pageSizeInput.value = String(settingsStore.getAll().pageSize);
      filterState.page = 1;
      renderSongList();
    });

    resetBtn.addEventListener('click', () => {
      filterState.keyword = '';
      filterState.categoryMode = '';
      filterState.utagePrefix = '';
      filterState.chartType = '';
      filterState.difficulty = '';
      filterState.version = '';
      filterState.minConst = '';
      filterState.maxConst = '';
      filterState.minBpm = '';
      filterState.maxBpm = '';
      filterState.sortBy = 'constant-desc';
      filterState.page = 1;

      kwInput.value = '';
      catSelect.value = '';
      utagePrefixSelect.value = '';
      typeSelect.value = '';
      diffSelect.value = '';
      verSelect.value = '';
      minConstInput.value = '';
      maxConstInput.value = '';
      minBpmInput.value = '';
      maxBpmInput.value = '';
      sortSelect.value = 'constant-desc';

      syncUtageModeVisibility();
      renderSongList();
      showFeedback('已重設所有篩選條件');
    });

    const unsubs = [
      eventBus.on('settings:changed', () => {
        if (!isMounted) return;
        const s = settingsStore.getAll();
        syncRegionAndDropdowns();
        renderSongList();
        detailModal.refreshIfOpen({ region: s.region, apBonusEnabled: s.apBonusEnabled });
      }),
      eventBus.on('scores:updated', () => {
        if (!isMounted) return;
        renderSongList();
        detailModal.refreshIfOpen();
      }),
      eventBus.on('favorites:updated', () => {
        if (!isMounted) return;
        syncRegionAndDropdowns();
        renderSongList();
        detailModal.refreshIfOpen();
      }),
      eventBus.on('songmeta:updated', () => {
        if (!isMounted) return;
        renderSongList();
        detailModal.refreshIfOpen();
      }),
    ];

    activeCleanup = () => {
      isMounted = false;
      unsubs.forEach((off) => off());
      closeScoreDialog();
      detailModal.destroy();
    };

    songMetaService.load();

    if (dataset) {
      syncRegionAndDropdowns();
      renderSongList();
    } else {
      loadDataset(false);
    }
  },

  unmount() {
    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }
  },
};
