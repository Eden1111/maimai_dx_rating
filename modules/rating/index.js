import { SITE_CONFIG } from '../../js/config/siteConfig.js';
import {
  dxdataService,
  getAvailableVersionsForRegion,
  getLatestVersionForRegion,
  getRegularCategoriesForRegion,
  getSheetConstantForRegion,
  getSheetVersionForRegion,
} from '../../js/services/dxdataService.js';
import { settingsStore } from '../../js/services/settingsStore.js';
import { scoresStore } from '../../js/services/scoresStore.js';
import { favoritesStore } from '../../js/services/favoritesStore.js';
import { songMetaService } from '../../js/services/songMetaService.js';
import { normalizeForSearch } from '../../js/utils/zhConverter.js';
import {
  B50_FC_FILTER_OPTIONS,
  calculateSingleRating,
  computeB50,
  describeB50Filters,
  FC_STATUS_OPTIONS,
} from '../../js/services/ratingCalculator.js';
import {
  downloadCanvasAsPng,
  getB50ImageThemes,
  preloadB50CoverImages,
  preloadB50ThemeImages,
  preloadPlayerCollectionImages,
  renderB50ToCanvas,
  resolveB50ThemeForSiteTheme,
} from './b50ImageExporter.js';
import { createChartTitleButton } from '../../js/core/sheetDetailViewer.js';
import {
  createChartPillGroup,
  createSongJacketEl,
  resolveImageName,
} from '../_shared/songJacket.js';

const DIFF_LABELS = Object.freeze({
  basic: 'BAS',
  advanced: 'ADV',
  expert: 'EXP',
  master: 'MAS',
  remaster: 'Re:M',
});

const FC_LABELS = Object.freeze({
  '': '-',
  fc: 'FC',
  'fc+': 'FC+',
  ap: 'AP',
  'ap+': 'AP+',
});

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

let activeCleanup = null;

export const ratingModule = {
  id: 'rating',
  title: 'Rating 試算',
  route: '/rating',
  category: SITE_CONFIG.categories.CALCULATOR,
  description: '單曲 Rating 即時試算、AP 額外 +1 開關、舊版 B35 與現行版 B15 自動分類排序與成績持久化。',
  status: 'active',
  showInNav: true,
  order: 20,

  mount(container, { eventBus }) {
    let isMounted = true;
    let dataset = dxdataService.getCachedDataset();
    let selectedSheet = null;
    let latestB50 = null;

    // 條件篩選 B50 狀態（包含曲庫查詢的所有篩選條件 ＋ FC/AP ＋ 多選難度與版本 ＋ 分組模式）
    const b50FilterState = {
      fcFilter: '',
      keyword: '',
      category: '',
      chartType: '',
      difficulties: [], // string[]
      versions: [], // string[]
      minConst: '',
      maxConst: '',
      minBpm: '',
      maxBpm: '',
      layoutMode: 'standard', // 'standard' | 'combined-50'
    };

    const pageEl = createEl('div', 'wf-page');

    // 1. 頁首區
    const header = createEl('header', 'wf-section wf-page-header');
    const headerTop = createEl('div', 'wf-page-header-top');
    headerTop.append(
      createEl('span', 'wf-tag', SITE_CONFIG.categories.CALCULATOR),
      Object.assign(createEl('a', 'wf-link', '← 返回首頁'), { href: '#/' })
    );
    header.append(
      headerTop,
      createEl('h1', '', 'Rating 與 B50 試算'),
      createEl(
        'p',
        'wf-meta',
        '採用標準 maimai DX Rating 公式；宴會場譜面不計入 B50，成績自動儲存於本機 localStorage。'
      )
    );

    // 2. 全域計分規則設定列（區域、現行版本覆寫、AP+1 開關、範例測試成績）
    const configSection = createEl('section', 'wf-section wf-panel');
    const configRow = createEl('div', 'wf-toolbar');

    const leftControls = createEl('div', 'wf-inline-controls');

    const regionLabel = createEl('label', 'wf-inline-field');
    regionLabel.append(createEl('span', '', '區域：'));
    const regionSelect = document.createElement('select');
    regionSelect.className = 'wf-input';
    regionSelect.innerHTML = `
      <option value="intl">國際版 (INTL)</option>
      <option value="jp">日版 (JP)</option>
    `;
    regionLabel.append(regionSelect);

    const verLabel = createEl('label', 'wf-inline-field');
    verLabel.append(createEl('span', '', '現行基準版本：'));
    const versionOverrideSelect = document.createElement('select');
    versionOverrideSelect.className = 'wf-input';
    verLabel.append(versionOverrideSelect);

    const scopeLabel = createEl('label', 'wf-inline-field');
    scopeLabel.append(createEl('span', '', 'B15 範圍：'));
    const scopeSelect = document.createElement('select');
    scopeSelect.className = 'wf-input';
    scopeSelect.innerHTML = `
      <option value="current-and-prev">當前版本 ＋ 上一個版本（預設）</option>
      <option value="current-only">僅當前版本</option>
    `;
    scopeLabel.append(scopeSelect);

    const apToggleBtn = createEl('button', 'wf-button', '');
    apToggleBtn.type = 'button';

    leftControls.append(regionLabel, verLabel, scopeLabel, apToggleBtn);

    const rightControls = createEl('div', 'wf-inline-controls');
    const exportImgBtn = createEl('button', 'wf-button', '匯出 B50 圖片');
    exportImgBtn.type = 'button';
    const loadSampleBtn = createEl('button', 'wf-button', '載入範例測試成績');
    loadSampleBtn.type = 'button';
    const goTransferLink = Object.assign(createEl('a', 'wf-button', '匯入／匯出 JSON'), {
      href: '#/data-transfer',
    });
    rightControls.append(exportImgBtn, loadSampleBtn, goTransferLink);

    configRow.append(leftControls, rightControls);
    const feedbackLine = createEl('p', 'wf-meta wf-feedback', '');
    configSection.append(configRow, feedbackLine);

    // 3. 單曲即時試算區（同時支援手動定數與選曲儲存）
    const calcSection = createEl('section', 'wf-section wf-panel');
    calcSection.append(createEl('h2', '', '單曲即時試算與快速記分'));

    const calcTwoCol = createEl('div', 'wf-two-col');

    // 左欄：參數輸入
    const calcForm = document.createElement('form');
    calcForm.className = 'wf-section';

    // 曲庫快選搜尋
    const pickerField = createEl('div', 'wf-field');
    pickerField.append(createEl('span', 'wf-field-label', '從曲庫選歌（選填，選取後可直接存入 B50）'));
    const pickerSearch = document.createElement('input');
    pickerSearch.type = 'search';
    pickerSearch.className = 'wf-input';
    pickerSearch.placeholder = '輸入曲名關鍵字篩選譜面...';
    pickerSearch.setAttribute('aria-label', '輸入曲名關鍵字篩選譜面');
    pickerField.append(pickerSearch);

    const sheetSelect = document.createElement('select');
    sheetSelect.className = 'wf-input';
    sheetSelect.setAttribute('aria-label', '選擇曲庫譜面');
    pickerField.append(sheetSelect);

    // 譜面定數與達成率上方的模式提示列
    const calcModeLine = createEl('p', 'wf-field-label', '純手動輸入定數（不綁定譜面）');
    calcModeLine.style.marginBottom = '0';

    // 定數與達成率
    const numRow = createEl('div', 'wf-two-col');

    const constField = createEl('label', 'wf-field');
    constField.append(createEl('span', 'wf-field-label', '譜面定數（例如 14.5）'));
    const constInput = document.createElement('input');
    constInput.type = 'number';
    constInput.step = '0.1';
    constInput.min = '1.0';
    constInput.max = '15.5';
    constInput.value = '14.5';
    constInput.className = 'wf-input';
    constField.append(constInput);

    const accField = createEl('label', 'wf-field');
    accField.append(createEl('span', 'wf-field-label', '達成率 %（0 ～ 101.0000）'));
    const accInput = document.createElement('input');
    accInput.type = 'number';
    accInput.step = '0.0001';
    accInput.min = '0';
    accInput.max = '101';
    accInput.value = '100.5000';
    accInput.className = 'wf-input';
    accField.append(accInput);

    numRow.append(constField, accField);

    const fcField = createEl('label', 'wf-field');
    fcField.append(createEl('span', 'wf-field-label', 'FC / AP 狀態'));
    const fcSelect = document.createElement('select');
    fcSelect.className = 'wf-input';
    FC_STATUS_OPTIONS.forEach((opt) => {
      const o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      fcSelect.append(o);
    });
    fcField.append(fcSelect);

    const calcActions = createEl('div', 'wf-actions');
    const saveSingleBtn = createEl('button', 'wf-button', '儲存所選譜面至我的成績');
    saveSingleBtn.type = 'submit';
    saveSingleBtn.disabled = true;
    const clearSelectBtn = createEl('button', 'wf-button', '切換為純手動試算');
    clearSelectBtn.type = 'button';
    calcActions.append(saveSingleBtn, clearSelectBtn);

    calcForm.append(pickerField, calcModeLine, numRow, fcField, calcActions);

    // 右欄：即時試算結果
    const calcResultBox = createEl('div', 'wf-placeholder-box wf-calc-result');
    calcTwoCol.append(calcForm, calcResultBox);
    calcSection.append(calcTwoCol);

    // 3.5 條件篩選 B50 面板（生成特定條件之專屬 B50，如僅 AP、僅 FC、特定版本、難度、曲庫條件等）
    const b50FilterSection = createEl('section', 'wf-section wf-panel');
    const b50FilterDetails = document.createElement('details');
    b50FilterDetails.className = 'wf-song-item';
    const b50FilterSummary = createEl(
      'summary',
      'wf-song-summary',
      '條件篩選 B50（產生僅 AP／僅 FC／特定版本／難度／曲庫條件之 B50）— 點擊展開'
    );
    b50FilterDetails.append(b50FilterSummary);

    const b50FilterBody = createEl('div', 'wf-song-sheets');

    // 快速預設按鈕列
    const presetBar = createEl('div', 'wf-inline-controls');
    const presetFullBtn = createEl('button', 'wf-button wf-button-sm', '重置（完整 B50）');
    presetFullBtn.type = 'button';
    const presetApBtn = createEl('button', 'wf-button wf-button-sm', '快速：僅 AP 以上 B50');
    presetApBtn.type = 'button';
    const presetFcBtn = createEl('button', 'wf-button wf-button-sm', '快速：僅 FC 以上 B50');
    presetFcBtn.type = 'button';
    const presetMasBtn = createEl('button', 'wf-button wf-button-sm', '快速：僅 MASTER B50');
    presetMasBtn.type = 'button';
    presetBar.append(presetFullBtn, presetApBtn, presetFcBtn, presetMasBtn);

    const b50FilterGrid = createEl('div', 'wf-filter-grid');

    // (1) FC / AP 狀態
    const fFcField = createEl('label', 'wf-field');
    fFcField.append(createEl('span', 'wf-field-label', 'FC / AP 條件'));
    const fFcSelect = document.createElement('select');
    fFcSelect.className = 'wf-input';
    B50_FC_FILTER_OPTIONS.forEach((opt) => {
      const o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      fFcSelect.append(o);
    });
    fFcField.append(fFcSelect);

    // (2) 關鍵字（曲名／曲師／譜師／別名／譜面標籤）
    const fKwField = createEl('label', 'wf-field');
    fKwField.append(createEl('span', 'wf-field-label', '關鍵字（曲名／曲師／譜師／別名／標籤）'));
    const fKwInput = document.createElement('input');
    fKwInput.type = 'search';
    fKwInput.className = 'wf-input';
    fKwInput.placeholder = '支援繁簡與日文漢字搜尋...';
    fKwField.append(fKwInput);

    // (3) 歌曲分類（含我的最愛）
    const fCatField = createEl('label', 'wf-field');
    fCatField.append(createEl('span', 'wf-field-label', '歌曲分類'));
    const fCatSelect = document.createElement('select');
    fCatSelect.className = 'wf-input';
    fCatField.append(fCatSelect);

    // (4) 譜面類型
    const fTypeField = createEl('label', 'wf-field');
    fTypeField.append(createEl('span', 'wf-field-label', '譜面類型'));
    const fTypeSelect = document.createElement('select');
    fTypeSelect.className = 'wf-input';
    fTypeSelect.innerHTML = `
      <option value="">全部類型（DX / STD）</option>
      <option value="dx">僅 DX 譜面</option>
      <option value="std">僅標準 (STD) 譜面</option>
    `;
    fTypeField.append(fTypeSelect);

    // (5) 定數區間
    const fConstField = createEl('div', 'wf-field');
    fConstField.append(createEl('span', 'wf-field-label', '定數區間（最低 ～ 最高）'));
    const fConstRange = createEl('div', 'wf-range-row');
    const fMinConstInput = document.createElement('input');
    fMinConstInput.type = 'number';
    fMinConstInput.step = '0.1';
    fMinConstInput.min = '1';
    fMinConstInput.max = '15.5';
    fMinConstInput.placeholder = '最低';
    fMinConstInput.className = 'wf-input';
    const fMaxConstInput = document.createElement('input');
    fMaxConstInput.type = 'number';
    fMaxConstInput.step = '0.1';
    fMaxConstInput.min = '1';
    fMaxConstInput.max = '15.5';
    fMaxConstInput.placeholder = '最高';
    fMaxConstInput.className = 'wf-input';
    fConstRange.append(fMinConstInput, createEl('span', '', '～'), fMaxConstInput);
    fConstField.append(fConstRange);

    // (6) BPM 區間
    const fBpmField = createEl('div', 'wf-field');
    fBpmField.append(createEl('span', 'wf-field-label', 'BPM 區間（最低 ～ 最高）'));
    const fBpmRange = createEl('div', 'wf-range-row');
    const fMinBpmInput = document.createElement('input');
    fMinBpmInput.type = 'number';
    fMinBpmInput.step = '1';
    fMinBpmInput.min = '1';
    fMinBpmInput.max = '999';
    fMinBpmInput.placeholder = '最低';
    fMinBpmInput.className = 'wf-input';
    const fMaxBpmInput = document.createElement('input');
    fMaxBpmInput.type = 'number';
    fMaxBpmInput.step = '1';
    fMaxBpmInput.min = '1';
    fMaxBpmInput.max = '999';
    fMaxBpmInput.placeholder = '最高';
    fMaxBpmInput.className = 'wf-input';
    fBpmRange.append(fMinBpmInput, createEl('span', '', '～'), fMaxBpmInput);
    fBpmField.append(fBpmRange);

    // (7) 分榜模式
    const fLayoutField = createEl('label', 'wf-field');
    fLayoutField.append(createEl('span', 'wf-field-label', 'B50 分榜模式'));
    const fLayoutSelect = document.createElement('select');
    fLayoutSelect.className = 'wf-input';
    fLayoutSelect.innerHTML = `
      <option value="standard">標準 B35（舊版）＋ B15（現行版）</option>
      <option value="combined-50">合併取前 50 首（不分新舊版，適合篩選特定舊版本）</option>
    `;
    fLayoutField.append(fLayoutSelect);

    b50FilterGrid.append(
      fFcField,
      fKwField,
      fCatField,
      fTypeField,
      fConstField,
      fBpmField,
      fLayoutField
    );

    // (8) 難度多選區
    const fDiffGroup = createEl('div', 'wf-field');
    fDiffGroup.append(createEl('span', 'wf-field-label', '難度篩選（可多選，全不勾＝全部難度）'));
    const fDiffChecks = createEl('div', 'wf-checkbox-group');
    const diffCheckboxes = new Map();
    [
      ['basic', 'BASIC'],
      ['advanced', 'ADVANCED'],
      ['expert', 'EXPERT'],
      ['master', 'MASTER'],
      ['remaster', 'Re:MASTER'],
    ].forEach(([val, label]) => {
      const lbl = createEl('label', 'wf-checkbox-pill');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.value = val;
      cb.addEventListener('change', () => {
        b50FilterState.difficulties = [...diffCheckboxes.entries()]
          .filter(([, el]) => el.checked)
          .map(([k]) => k);
        renderB50();
      });
      diffCheckboxes.set(val, cb);
      lbl.append(cb, createEl('span', '', label));
      fDiffChecks.append(lbl);
    });
    fDiffGroup.append(fDiffChecks);

    // (9) 版本多選區
    const fVerGroup = createEl('div', 'wf-field');
    const fVerHead = createEl('div', 'wf-toolbar');
    fVerHead.append(createEl('span', 'wf-field-label', '版本篩選（可多選，全不勾＝全部版本）'));
    const clearVerChecksBtn = createEl('button', 'wf-button wf-button-sm', '清除版本勾選');
    clearVerChecksBtn.type = 'button';
    fVerHead.append(clearVerChecksBtn);
    const fVerChecks = createEl('div', 'wf-checkbox-group wf-version-checks');
    fVerGroup.append(fVerHead, fVerChecks);

    b50FilterBody.append(presetBar, b50FilterGrid, fDiffGroup, fVerGroup);
    b50FilterDetails.append(b50FilterBody);
    b50FilterSection.append(b50FilterDetails);

    // 4. B50 總覽摘要卡
    const statsGrid = createEl('section', 'wf-grid wf-stats-grid');

    // 5. B15 / B35（或合併前 50 首）列表容器
    const combined50Section = createEl('section', 'wf-section wf-panel');
    combined50Section.hidden = true;
    const b15Section = createEl('section', 'wf-section wf-panel');
    const b35Section = createEl('section', 'wf-section wf-panel');
    const overflowSection = createEl('section', 'wf-section wf-panel wf-dashed');

    // B50 圖片匯出預覽視窗（原生 <dialog>，預留風格切換選單供階段三擴充）
    const exportDialog = document.createElement('dialog');
    exportDialog.className = 'wf-dialog wf-dialog-wide';
    exportDialog.setAttribute('aria-label', '匯出 B50 圖片預覽');
    exportDialog.addEventListener('click', (e) => {
      if (e.target === exportDialog) closeExportDialog();
    });

    function closeExportDialog() {
      if (exportDialog.open) {
        if (typeof exportDialog.close === 'function') exportDialog.close();
        else exportDialog.removeAttribute('open');
      }
    }

    function openExportDialog() {
      if (!latestB50) {
        setFeedback('曲庫尚在載入中，請稍候再匯出 B50 圖片。');
        return;
      }

      exportDialog.innerHTML = '';
      const body = createEl('div', 'wf-dialog-body');

      const dlgHeader = createEl('header', 'wf-dialog-header');
      const titleWrap = createEl('div', 'wf-dialog-title-wrap');
      titleWrap.append(
        createEl('span', 'wf-tag', '純前端 Canvas 輸出'),
        createEl('h2', '', '匯出 B50 圖片（PNG）')
      );
      const closeBtn = createEl('button', 'wf-button wf-button-sm', '關閉 ✕');
      closeBtn.type = 'button';
      closeBtn.addEventListener('click', closeExportDialog);
      dlgHeader.append(titleWrap, closeBtn);

      // 匯出參數列（玩家名稱 + 主題風格選擇器，供階段三直接擴充主題）
      const controlsGrid = createEl('div', 'wf-filter-grid');

      const nameField = createEl('label', 'wf-field');
      nameField.append(createEl('span', 'wf-field-label', '玩家名稱（自動帶入已匯入 ID，亦可手動修改）'));
      const playerNameInput = document.createElement('input');
      playerNameInput.type = 'text';
      playerNameInput.maxLength = 32;
      playerNameInput.placeholder = '例如：Eden';
      playerNameInput.className = 'wf-input';
      playerNameInput.value = scoresStore.getPlayer().name || '';
      nameField.append(playerNameInput);

      const themeField = createEl('label', 'wf-field');
      themeField.append(createEl('span', 'wf-field-label', '圖片背景與美術風格（預設跟隨目前網站主題）'));
      const themeSelect = document.createElement('select');
      themeSelect.className = 'wf-input';
      getB50ImageThemes().forEach((t) => {
        const opt = document.createElement('option');
        opt.value = t.id;
        opt.textContent = t.name;
        themeSelect.append(opt);
      });
      const currentSiteTheme = document.documentElement?.dataset?.theme || 'circle';
      const syncedThemeId = resolveB50ThemeForSiteTheme(currentSiteTheme);
      if ([...themeSelect.options].some((o) => o.value === syncedThemeId)) {
        themeSelect.value = syncedThemeId;
      }
      themeField.append(themeSelect);

      controlsGrid.append(nameField, themeField);

      const actionBar = createEl('div', 'wf-actions');
      const downloadPngBtn = createEl('button', 'wf-button', '下載 PNG 圖片');
      downloadPngBtn.type = 'button';
      const dlgHint = createEl('span', 'wf-meta', '正在載入曲繪封面...');
      actionBar.append(downloadPngBtn, dlgHint);

      const previewWrap = createEl('div', 'wf-canvas-preview-wrap');
      const previewCanvas = document.createElement('canvas');
      previewCanvas.className = 'wf-canvas-preview';
      previewWrap.append(previewCanvas);

      const playerProfile = scoresStore.getPlayer();
      let loadedCoverMap = new Map();
      let loadedPlayerAssets = null;
      let dialogClosed = false;

      const redrawPreview = () => {
        renderB50ToCanvas(latestB50, {
          canvas: previewCanvas,
          themeId: themeSelect.value,
          playerName: playerNameInput.value,
          player: playerProfile,
          playerAssets: loadedPlayerAssets,
          siteTitle: SITE_CONFIG.siteTitle,
          exportedAt: new Date(),
          dataset,
          coverMap: loadedCoverMap,
        });
      };

      const themeAssetsPromise = preloadB50ThemeImages(themeSelect.value).then(() => {
        if (!dialogClosed) redrawPreview();
      });

      const playerAssetsPromise = preloadPlayerCollectionImages(playerProfile).then((assets) => {
        loadedPlayerAssets = assets;
        if (!dialogClosed) redrawPreview();
        return assets;
      });

      const coverLoadPromise = Promise.all([
        themeAssetsPromise,
        playerAssetsPromise,
        preloadB50CoverImages(latestB50, {
          dataset,
          onProgress: (done, total) => {
            if (dialogClosed) return;
            dlgHint.textContent = `正在載入曲繪封面（${done} / ${total}）...`;
            if (done % 6 === 0 || done === total) {
              redrawPreview();
            }
          },
        }),
      ]).then(([, , map]) => {
        loadedCoverMap = map;
        if (!dialogClosed) {
          redrawPreview();
          dlgHint.textContent =
            map.size > 0
              ? `曲繪封面與主題背景載入完成（共 ${map.size} 張曲繪），可直接下載高解析度 PNG。`
              : '預覽就緒（離線或無曲繪時將自動使用難度漸層背景），可直接下載 PNG。';
        }
        return map;
      });

      const onSiteThemeChanged = (ev) => {
        if (dialogClosed) return;
        const nextId = resolveB50ThemeForSiteTheme(ev?.detail?.theme?.id || document.documentElement?.dataset?.theme);
        if ([...themeSelect.options].some((o) => o.value === nextId)) {
          themeSelect.value = nextId;
          preloadB50ThemeImages(nextId).then(() => {
            if (!dialogClosed) redrawPreview();
          });
        }
      };
      window.addEventListener('dx-theme:changed', onSiteThemeChanged);

      exportDialog.addEventListener(
        'close',
        () => {
          dialogClosed = true;
          window.removeEventListener('dx-theme:changed', onSiteThemeChanged);
        },
        { once: true }
      );

      playerNameInput.addEventListener('input', () => {
        scoresStore.setPlayerName(playerNameInput.value);
        redrawPreview();
      });
      themeSelect.addEventListener('change', () => {
        redrawPreview();
        preloadB50ThemeImages(themeSelect.value).then(() => {
          if (!dialogClosed) redrawPreview();
        });
      });

      downloadPngBtn.addEventListener('click', async () => {
        downloadPngBtn.disabled = true;
        try {
          dlgHint.textContent = '確認曲繪與主題背景並輸出 PNG 中...';
          await Promise.all([coverLoadPromise, preloadB50ThemeImages(themeSelect.value)]);
          redrawPreview();
          const d = new Date();
          const pad = (n) => String(n).padStart(2, '0');
          const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}`;
          const filename = `maimai-b50-${latestB50.totalRating}-${stamp}.png`;
          await downloadCanvasAsPng(previewCanvas, filename);
          dlgHint.textContent = `已下載 ${filename}`;
          setFeedback(`已匯出並下載 B50 圖片（${filename}）。`);
        } finally {
          downloadPngBtn.disabled = false;
        }
      });

      body.append(dlgHeader, controlsGrid, actionBar, previewWrap);
      exportDialog.append(body);
      redrawPreview();

      if (typeof exportDialog.showModal === 'function') {
        exportDialog.showModal();
      } else {
        exportDialog.setAttribute('open', '');
      }
    }

    pageEl.append(
      header,
      configSection,
      calcSection,
      b50FilterSection,
      statsGrid,
      combined50Section,
      b15Section,
      b35Section,
      overflowSection,
      exportDialog
    );
    container.appendChild(pageEl);

    function setFeedback(text) {
      feedbackLine.textContent = text;
    }

    function syncControls() {
      const settings = settingsStore.getAll();
      regionSelect.value = settings.region;
      scopeSelect.value = settings.b15VersionScope;
      apToggleBtn.textContent = settings.apBonusEnabled
        ? 'AP / AP+ 額外 +1：開啟（點此關閉）'
        : 'AP / AP+ 額外 +1：關閉（點此開啟）';
      apToggleBtn.setAttribute('aria-pressed', String(settings.apBonusEnabled));

      if (!dataset) return;

      const availableVersions = getAvailableVersionsForRegion(dataset, settings.region);
      const autoVer = getLatestVersionForRegion(dataset, settings.region);

      versionOverrideSelect.innerHTML = '';
      const autoOpt = document.createElement('option');
      autoOpt.value = '';
      autoOpt.textContent = `自動偵測（目前：${autoVer || '無'}）`;
      versionOverrideSelect.append(autoOpt);

      availableVersions.forEach((ver) => {
        const opt = document.createElement('option');
        opt.value = ver;
        opt.textContent = ver;
        versionOverrideSelect.append(opt);
      });

      if (
        settings.currentVersionOverride &&
        availableVersions.includes(settings.currentVersionOverride)
      ) {
        versionOverrideSelect.value = settings.currentVersionOverride;
      } else {
        versionOverrideSelect.value = '';
      }

      // 同步條件篩選 B50 的歌曲分類與多選版本清單
      const prevCat = b50FilterState.category;
      const regularCats = getRegularCategoriesForRegion(dataset, settings.region);
      fCatSelect.innerHTML = '';
      fCatSelect.append(
        Object.assign(document.createElement('option'), {
          value: '',
          textContent: '全部一般分類',
        }),
        Object.assign(document.createElement('option'), {
          value: '__FAVORITES__',
          textContent: '【專屬】我的最愛（♥ 歌曲／譜面）',
        })
      );
      regularCats.forEach((cat) => {
        fCatSelect.append(
          Object.assign(document.createElement('option'), { value: cat, textContent: cat })
        );
      });
      if ([...fCatSelect.options].some((o) => o.value === prevCat)) {
        fCatSelect.value = prevCat;
      } else {
        b50FilterState.category = '';
        fCatSelect.value = '';
      }

      // 版本多選 checkbox
      b50FilterState.versions = b50FilterState.versions.filter((v) =>
        availableVersions.includes(v)
      );
      fVerChecks.innerHTML = '';
      availableVersions.forEach((ver) => {
        const lbl = createEl('label', 'wf-checkbox-pill');
        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.value = ver;
        cb.checked = b50FilterState.versions.includes(ver);
        cb.addEventListener('change', () => {
          const selected = [...fVerChecks.querySelectorAll('input[type="checkbox"]:checked')].map(
            (el) => el.value
          );
          b50FilterState.versions = selected;
          renderB50();
        });
        lbl.append(cb, createEl('span', '', ver));
        fVerChecks.append(lbl);
      });
    }

    function syncCalcModeLine() {
      if (!selectedSheet) {
        calcModeLine.textContent = '純手動輸入定數（不綁定譜面）';
        return;
      }
      const settings = settingsStore.getAll();
      const typeLabel = selectedSheet.type.toUpperCase();
      const diffLabel = DIFF_LABELS[selectedSheet.difficulty] || selectedSheet.difficulty.toUpperCase();
      const sheetConst = getSheetConstantForRegion(selectedSheet, settings.region);
      calcModeLine.textContent = `已綁定譜面：${selectedSheet.songTitle} [${typeLabel} ${diffLabel} ${sheetConst.toFixed(1)}]`;
    }

    function applySelectedSheetInputs(sheet) {
      if (!sheet) return;
      constInput.value = getSheetConstantForRegion(sheet, settingsStore.getAll().region).toFixed(1);
      const existing = scoresStore.getByKey(sheet.key);
      if (existing) {
        accInput.value = existing.achievement.toFixed(4);
        fcSelect.value = existing.fcStatus;
      }
    }

    function refreshSheetPicker({ autoSelectFirst = false } = {}) {
      const prevKey = selectedSheet?.key || '';
      sheetSelect.innerHTML = '';

      if (!dataset) {
        const loadingOpt = document.createElement('option');
        loadingOpt.value = '';
        loadingOpt.textContent = '-- 曲庫載入中... --';
        sheetSelect.append(loadingOpt);
        selectedSheet = null;
        saveSingleBtn.disabled = true;
        syncCalcModeLine();
        return;
      }

      const settings = settingsStore.getAll();
      const normKw = normalizeForSearch(pickerSearch.value);
      const matches = [];

      for (const song of dataset.songs) {
        if (normKw) {
          const hay = normalizeForSearch(`${song.title} ${song.artist}`);
          const aliases = songMetaService.getAllAliasesForSong(song);
          const aliasHit = aliases.some((al) => normalizeForSearch(al).includes(normKw));
          if (!hay.includes(normKw) && !aliasHit) continue;
        }
        for (const sheet of song.sheets) {
          if (sheet.isUtage || !sheet.regions[settings.region]) continue;
          matches.push(sheet);
        }
      }

      matches.sort((a, b) => {
        if (b.constant !== a.constant) return b.constant - a.constant;
        return a.songTitle.localeCompare(b.songTitle, 'ja');
      });

      const cappedMatches = matches.slice(0, 150);

      if (cappedMatches.length === 0) {
        const emptyOpt = document.createElement('option');
        emptyOpt.value = '';
        emptyOpt.textContent = '-- 找不到符合的歌曲／譜面 --';
        sheetSelect.append(emptyOpt);
        selectedSheet = null;
        saveSingleBtn.disabled = true;
        syncCalcModeLine();
        return;
      }

      // 未輸入關鍵字時在最上方保留「請選擇歌曲／譜面」提示項；輸入關鍵字後直接顯示符合歌名
      if (!normKw) {
        const placeholderOpt = document.createElement('option');
        placeholderOpt.value = '';
        placeholderOpt.textContent = `-- 請選擇歌曲／譜面（共 ${matches.length} 張）--`;
        sheetSelect.append(placeholderOpt);
      }

      cappedMatches.forEach((sheet) => {
        const opt = document.createElement('option');
        opt.value = sheet.key;
        const typeLabel = sheet.type.toUpperCase();
        const diffLabel = DIFF_LABELS[sheet.difficulty] || sheet.difficulty.toUpperCase();
        const ver = getSheetVersionForRegion(sheet, settings.region);
        const sheetConst = getSheetConstantForRegion(sheet, settings.region);
        opt.textContent = `${sheet.songTitle} [${typeLabel} ${diffLabel} ${sheetConst.toFixed(1)}] (${ver})`;
        sheetSelect.append(opt);
      });

      if (prevKey && cappedMatches.some((s) => s.key === prevKey)) {
        sheetSelect.value = prevKey;
        selectedSheet = dataset.sheetByKey.get(prevKey) || null;
      } else if (normKw && autoSelectFirst) {
        const firstSheet = cappedMatches[0];
        sheetSelect.value = firstSheet.key;
        selectedSheet = firstSheet;
        applySelectedSheetInputs(firstSheet);
      } else {
        sheetSelect.value = '';
        selectedSheet = null;
      }
      saveSingleBtn.disabled = !selectedSheet;
      syncCalcModeLine();
    }

    function renderSingleCalcPreview() {
      const settings = settingsStore.getAll();
      const constant = Number(constInput.value);
      const achievement = Number(accInput.value);
      const fcStatus = fcSelect.value;

      const calc = calculateSingleRating({
        constant,
        achievement,
        fcStatus,
        apBonusEnabled: settings.apBonusEnabled,
      });

      calcResultBox.innerHTML = '';

      const title = createEl('h3', '', '即時試算結果');
      const bigNum = createEl('p', 'wf-big-stat', `單曲 Rating：${calc.rating}`);
      const formulaDetail = createEl(
        'p',
        'wf-meta',
        `階級：${calc.rank}｜係數：${calc.factor.toFixed(1)}｜計入達成率：${calc.cappedAchievement.toFixed(4)}%｜基礎分 ${calc.baseRating}${calc.apBonus ? ' + AP加成 1' : ''}`
      );

      calcResultBox.append(title, bigNum, formulaDetail);

      if (selectedSheet && latestB50) {
        const sheetVer = getSheetVersionForRegion(selectedSheet, settings.region);
        const isNew = latestB50.b15Versions.includes(sheetVer);
        const bucketName = isNew ? 'B15（新曲／現行）' : 'B35（舊曲）';
        const floor = isNew ? latestB50.b15Floor : latestB50.b35Floor;
        const existing = scoresStore.getByKey(selectedSheet.key);

        let impactText = '';
        if (existing) {
          const oldCalc = calculateSingleRating({
            constant: selectedSheet.constant,
            achievement: existing.achievement,
            fcStatus: existing.fcStatus,
            apBonusEnabled: settings.apBonusEnabled,
          });
          const diff = calc.rating - oldCalc.rating;
          impactText = `此譜面目前記錄為 ${existing.achievement.toFixed(4)}%（Rt ${oldCalc.rating}），本次試算差值：${diff >= 0 ? `+${diff}` : diff}。`;
        } else if (calc.rating > floor) {
          impactText = `目前 ${bucketName} 地板為 ${floor}，若儲存此成績可入榜（預計淨增約 +${calc.rating - floor}）。`;
        } else {
          impactText = `目前 ${bucketName} 地板為 ${floor}，此成績低於或等於地板值，暫不會置換進榜。`;
        }

        const selectedRow = createEl('div', 'wf-song-card-row');
        selectedRow.append(
          createSongJacketEl({
            imageName: resolveImageName(selectedSheet, dataset),
            title: selectedSheet.songTitle,
            size: 'sm',
          })
        );
        const selectedInfo = createEl('div', 'wf-song-card-info');
        selectedInfo.append(
          createChartTitleButton({
            title: selectedSheet.songTitle,
            key: selectedSheet.key,
            songId: selectedSheet.songId,
            type: selectedSheet.type,
            difficulty: selectedSheet.difficulty,
          }),
          createChartPillGroup({
            type: selectedSheet.type,
            difficulty: selectedSheet.difficulty,
            constant: getSheetConstantForRegion(selectedSheet, settings.region),
            level: selectedSheet.level,
          }),
          createEl('span', 'wf-meta', `${sheetVer} → 歸類 ${bucketName}`)
        );
        selectedRow.append(selectedInfo);

        calcResultBox.append(selectedRow, createEl('p', 'wf-meta', impactText));
      } else {
        calcResultBox.append(
          createEl('p', 'wf-meta', '提示：上方從曲庫選取譜面後，即可預覽 B35／B15 歸類並直接儲存至我的成績。')
        );
      }
    }

    function createScoreTable(titleText, subtitleText, entries, maxSlots) {
      const fragment = document.createDocumentFragment();
      fragment.append(createEl('h2', '', `${titleText}（${entries.length}${maxSlots ? ` / ${maxSlots}` : ''}）`));
      if (subtitleText) {
        fragment.append(createEl('p', 'wf-meta', subtitleText));
      }

      if (entries.length === 0) {
        fragment.append(
          createEl(
            'div',
            'wf-placeholder-box wf-dashed',
            '尚無此分組的成績紀錄。可至曲庫查詢快速加入、使用上方選歌儲存，或點選「載入範例測試成績」。'
          )
        );
        return fragment;
      }

      const tableWrap = createEl('div', 'wf-table-wrap');
      const table = createEl('table', 'wf-table');

      table.innerHTML = `
        <thead>
          <tr>
            <th>#</th>
            <th>曲名／譜面</th>
            <th>版本</th>
            <th>定數</th>
            <th>達成率</th>
            <th>狀態</th>
            <th>階級</th>
            <th>Rating</th>
            <th>遊玩次數</th>
            <th>操作</th>
          </tr>
        </thead>
      `;

      const tbody = document.createElement('tbody');

      entries.forEach((item, index) => {
        const tr = document.createElement('tr');

        const tdRank = createEl('td', '', String(index + 1));

        const tdTitle = document.createElement('td');
        const songCardRow = createEl('div', 'wf-song-card-row');
        songCardRow.append(
          createSongJacketEl({
            imageName: resolveImageName(item, dataset),
            title: item.title,
            size: 'sm',
          })
        );
        const songCardInfo = createEl('div', 'wf-song-card-info');
        songCardInfo.append(
          createChartTitleButton({
            title: item.title,
            key: item.key,
            songId: item.songId,
            type: item.type,
            difficulty: item.difficulty,
          }),
          createChartPillGroup({
            type: item.type,
            difficulty: item.difficulty,
            constant: item.constant,
            level: item.level,
          })
        );
        songCardRow.append(songCardInfo);
        tdTitle.append(songCardRow);

        const tdVer = createEl('td', '', item.version || '-');
        const tdConst = createEl('td', '', item.constant.toFixed(1));
        const tdAcc = createEl('td', '', `${item.achievement.toFixed(4)}%`);
        const tdFc = createEl('td', '', FC_LABELS[item.fcStatus] || '-');
        const tdGrade = createEl('td', '', item.rank);
        const tdRating = createEl(
          'td',
          '',
          item.apBonus ? `${item.rating} (+1)` : String(item.rating)
        );
        const tdPlayCount = createEl(
          'td',
          '',
          item.playCount !== null && item.playCount !== undefined ? `${item.playCount} 次` : '-'
        );

        const tdOps = createEl('td', 'wf-table-ops');

        const editBtn = createEl('button', 'wf-button wf-button-sm', '帶入試算');
        editBtn.type = 'button';
        editBtn.addEventListener('click', () => {
          pickerSearch.value = item.title;
          refreshSheetPicker();
          if (dataset?.sheetByKey.has(item.key)) {
            sheetSelect.value = item.key;
            selectedSheet = dataset.sheetByKey.get(item.key);
            saveSingleBtn.disabled = false;
            syncCalcModeLine();
          }
          constInput.value = item.constant.toFixed(1);
          accInput.value = item.achievement.toFixed(4);
          fcSelect.value = item.fcStatus;
          renderSingleCalcPreview();
          window.scrollTo({ top: 0, behavior: 'auto' });
          setFeedback(`已將「${item.title}」帶入上方試算區，修改達成率後可直接覆蓋更新。`);
        });

        const delBtn = createEl('button', 'wf-button wf-button-sm', '刪除');
        delBtn.type = 'button';
        delBtn.addEventListener('click', () => {
          scoresStore.remove(item.recordKey || item.key);
          setFeedback(`已刪除「${item.title}」的成績紀錄`);
        });

        tdOps.append(editBtn, delBtn);
        tr.append(tdRank, tdTitle, tdVer, tdConst, tdAcc, tdFc, tdGrade, tdRating, tdPlayCount, tdOps);
        tbody.append(tr);
      });

      table.append(tbody);
      tableWrap.append(table);
      fragment.append(tableWrap);
      return fragment;
    }

    function renderB50() {
      const settings = settingsStore.getAll();
      const records = scoresStore.getAll();

      latestB50 = computeB50({
        records,
        dataset,
        region: settings.region,
        currentVersionOverride: settings.currentVersionOverride,
        b15VersionScope: settings.b15VersionScope,
        apBonusEnabled: settings.apBonusEnabled,
        filters: b50FilterState,
        layoutMode: b50FilterState.layoutMode,
        favoritesStore,
        songMetaService,
      });

      const activeSummary = describeB50Filters(b50FilterState);
      b50FilterSummary.textContent = activeSummary
        ? `條件篩選 B50（啟用中：${activeSummary}｜符合 ${latestB50.matchedRecordCount} 筆）— 點擊展開`
        : '條件篩選 B50（未啟用，目前顯示完整 B50；點擊展開可產生僅 AP／FC／特定版本／難度之 B50）';

      const b15VerText = latestB50.b15Versions.length > 0 ? latestB50.b15Versions.join(' + ') : '-';
      const isCombined = latestB50.layoutMode === 'combined-50';

      // 統計摘要卡
      statsGrid.innerHTML = '';
      const cards = isCombined
        ? [
            {
              label: latestB50.isFiltered ? '篩選後總 Rating（合併前 50）' : '總 Rating（合併前 50）',
              value: String(latestB50.totalRating),
              sub: `已入榜 ${latestB50.combined50.length} / 50｜地板 ${latestB50.combinedFloor}`,
            },
            {
              label: '符合篩選條件筆數',
              value: String(latestB50.matchedRecordCount),
              sub: `原總成績 ${records.length} 筆｜已排除 ${latestB50.filteredOutCount} 筆`,
            },
            {
              label: '分榜模式',
              value: '合併前 50',
              sub: '不分新舊版本取最高 50 首',
            },
            {
              label: '計分設定',
              value: settings.region.toUpperCase(),
              sub: `AP+1：${settings.apBonusEnabled ? '開啟' : '關閉'}`,
            },
          ]
        : [
            {
              label: latestB50.isFiltered ? '篩選後總 Rating（B50）' : '總 Rating（B50）',
              value: String(latestB50.totalRating),
              sub: `B35 (${latestB50.b35Total}) + B15 (${latestB50.b15Total})`,
            },
            {
              label: 'B35 舊版本小計',
              value: String(latestB50.b35Total),
              sub: `已入榜 ${latestB50.b35.length} / 35｜地板 ${latestB50.b35Floor}`,
            },
            {
              label: 'B15 現行版本小計',
              value: String(latestB50.b15Total),
              sub: `計入版本：${b15VerText}｜已入榜 ${latestB50.b15.length} / 15｜地板 ${latestB50.b15Floor}`,
            },
            {
              label: latestB50.isFiltered ? '符合篩選成績筆數' : '已儲存成績筆數',
              value: String(latestB50.isFiltered ? latestB50.matchedRecordCount : records.length),
              sub: `AP+1：${settings.apBonusEnabled ? '開啟' : '關閉'}${latestB50.isFiltered ? `｜原 ${records.length} 筆` : ''}${latestB50.unmatched.length ? `｜未匹配曲庫 ${latestB50.unmatched.length} 筆` : ''}`,
            },
          ];

      cards.forEach((c) => {
        const card = createEl('article', 'wf-card');
        card.append(
          createEl('span', 'wf-meta', c.label),
          createEl('strong', 'wf-big-stat', c.value),
          createEl('span', 'wf-meta', c.sub)
        );
        statsGrid.append(card);
      });

      // 依模式顯示合併前 50 首 或 B15 + B35
      combined50Section.hidden = !isCombined;
      b15Section.hidden = isCombined;
      b35Section.hidden = isCombined;

      if (isCombined) {
        combined50Section.innerHTML = '';
        combined50Section.append(
          createScoreTable(
            latestB50.isFiltered ? '條件篩選 Best 50 排行（合併前 50 首）' : 'Best 50 排行（合併前 50 首）',
            latestB50.filterSummary
              ? `套用條件：${latestB50.filterSummary}`
              : '不分新舊版本取最高 50 首。',
            latestB50.combined50,
            50
          )
        );
      } else {
        b15Section.innerHTML = '';
        b15Section.append(
          createScoreTable(
            'B15 現行版本排行',
            `目前計入 B15 的版本：${b15VerText}（區域：${settings.region.toUpperCase()}）${latestB50.filterSummary ? `｜篩選：${latestB50.filterSummary}` : ''}。`,
            latestB50.b15,
            15
          )
        );

        b35Section.innerHTML = '';
        b35Section.append(
          createScoreTable(
            'B35 舊版本排行',
            `非上述 B15 版本（${b15VerText}）且非宴會場之最佳 35 首譜面${latestB50.filterSummary ? `｜篩選：${latestB50.filterSummary}` : ''}。`,
            latestB50.b35,
            35
          )
        );
      }

      // 候補／溢出曲目區（供確認置換空間）
      overflowSection.innerHTML = '';
      const details = document.createElement('details');
      details.className = 'wf-song-item';
      const overflowBody = createEl('div', 'wf-song-sheets');

      if (isCombined) {
        const totalOv = latestB50.combinedOverflow.length;
        details.append(
          createEl('summary', 'wf-song-summary', `榜外候補成績（共 ${totalOv} 筆）— 點擊展開`)
        );
        if (totalOv === 0) {
          overflowBody.append(createEl('p', 'wf-meta', '目前沒有溢出前 50 名外的成績紀錄。'));
        } else {
          overflowBody.append(createScoreTable('Best 50 候補曲目', '', latestB50.combinedOverflow, 0));
        }
      } else {
        const totalOverflow = latestB50.b15Overflow.length + latestB50.b35Overflow.length;
        details.append(
          createEl(
            'summary',
            'wf-song-summary',
            `榜外候補成績（共 ${totalOverflow} 筆：B15 候補 ${latestB50.b15Overflow.length} 筆、B35 候補 ${latestB50.b35Overflow.length} 筆）— 點擊展開`
          )
        );
        if (totalOverflow === 0) {
          overflowBody.append(createEl('p', 'wf-meta', '目前沒有溢出 B50 排行外的成績紀錄。'));
        } else {
          if (latestB50.b15Overflow.length > 0) {
            overflowBody.append(createScoreTable('B15 候補曲目', '', latestB50.b15Overflow, 0));
          }
          if (latestB50.b35Overflow.length > 0) {
            overflowBody.append(createScoreTable('B35 候補曲目', '', latestB50.b35Overflow, 0));
          }
        }
      }
      details.append(overflowBody);
      overflowSection.append(details);

      renderSingleCalcPreview();
    }

    async function ensureDatasetLoaded() {
      if (!dataset) {
        setFeedback('正在載入曲庫以對應定數與版本...');
        try {
          dataset = await dxdataService.load();
        } catch (error) {
          if (!isMounted) return;
          setFeedback(`曲庫載入失敗：${error.message}`);
          return;
        }
      }
      if (!isMounted) return;
      syncControls();
      refreshSheetPicker();
      renderB50();
      setFeedback('');
    }

    // 事件監聽
    regionSelect.addEventListener('change', () => {
      settingsStore.setRegion(regionSelect.value);
    });

    versionOverrideSelect.addEventListener('change', () => {
      settingsStore.setCurrentVersionOverride(versionOverrideSelect.value);
    });

    scopeSelect.addEventListener('change', () => {
      settingsStore.setB15VersionScope(scopeSelect.value);
    });

    apToggleBtn.addEventListener('click', () => {
      const current = settingsStore.getAll().apBonusEnabled;
      settingsStore.setApBonusEnabled(!current);
      setFeedback(`已${!current ? '開啟' : '關閉'} AP / AP+ 額外 +1 Rating`);
    });

    exportImgBtn.addEventListener('click', openExportDialog);

    loadSampleBtn.addEventListener('click', async () => {
      loadSampleBtn.disabled = true;
      try {
        if (!dataset) dataset = await dxdataService.load();
        const settings = settingsStore.getAll();
        const res = await scoresStore.loadSampleScores({
          dataset,
          region: settings.region,
          currentVersionOverride: settings.currentVersionOverride,
          b15VersionScope: settings.b15VersionScope,
        });
        if (isMounted) {
          setFeedback(
            `已載入 ${res.totalCount} 筆範例測試成績（舊版 ${res.oldCount} 筆、現行版 ${res.newCount} 筆，可完整驗證 B35＋B15 與置換）。`
          );
        }
      } finally {
        if (isMounted) loadSampleBtn.disabled = false;
      }
    });

    pickerSearch.addEventListener('input', () => {
      refreshSheetPicker({ autoSelectFirst: true });
      renderSingleCalcPreview();
    });

    sheetSelect.addEventListener('change', () => {
      const key = sheetSelect.value;
      selectedSheet = key && dataset ? dataset.sheetByKey.get(key) || null : null;
      saveSingleBtn.disabled = !selectedSheet;
      if (selectedSheet) {
        applySelectedSheetInputs(selectedSheet);
      }
      syncCalcModeLine();
      renderSingleCalcPreview();
    });

    clearSelectBtn.addEventListener('click', () => {
      pickerSearch.value = '';
      selectedSheet = null;
      refreshSheetPicker();
      renderSingleCalcPreview();
    });

    constInput.addEventListener('input', renderSingleCalcPreview);
    accInput.addEventListener('input', renderSingleCalcPreview);
    fcSelect.addEventListener('change', renderSingleCalcPreview);

    calcForm.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!selectedSheet) {
        setFeedback('請先從上方曲庫選取一張譜面，才能儲存至我的成績。');
        return;
      }
      const acc = Number(accInput.value);
      const res = scoresStore.upsert({
        songId: selectedSheet.songId,
        type: selectedSheet.type,
        difficulty: selectedSheet.difficulty,
        achievement: acc,
        fcStatus: fcSelect.value,
      });
      if (res.ok) {
        setFeedback(
          `已${res.existed ? '更新' : '加入'}「${selectedSheet.songTitle}」成績：${acc.toFixed(4)}%`
        );
      } else {
        setFeedback(res.error || '儲存失敗');
      }
    });

    // 條件篩選 B50 控制事件
    function resetB50Filters() {
      b50FilterState.fcFilter = '';
      b50FilterState.keyword = '';
      b50FilterState.category = '';
      b50FilterState.chartType = '';
      b50FilterState.difficulties = [];
      b50FilterState.versions = [];
      b50FilterState.minConst = '';
      b50FilterState.maxConst = '';
      b50FilterState.minBpm = '';
      b50FilterState.maxBpm = '';
      b50FilterState.layoutMode = 'standard';

      fFcSelect.value = '';
      fKwInput.value = '';
      fCatSelect.value = '';
      fTypeSelect.value = '';
      fMinConstInput.value = '';
      fMaxConstInput.value = '';
      fMinBpmInput.value = '';
      fMaxBpmInput.value = '';
      fLayoutSelect.value = 'standard';
      diffCheckboxes.forEach((cb) => {
        cb.checked = false;
      });
      fVerChecks.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        cb.checked = false;
      });
    }

    presetFullBtn.addEventListener('click', () => {
      resetB50Filters();
      renderB50();
      setFeedback('已重置為完整 B50。');
    });

    presetApBtn.addEventListener('click', () => {
      resetB50Filters();
      b50FilterState.fcFilter = 'ap-up';
      fFcSelect.value = 'ap-up';
      renderB50();
      setFeedback('已套用篩選：僅 AP 以上（AP / AP+）B50。');
    });

    presetFcBtn.addEventListener('click', () => {
      resetB50Filters();
      b50FilterState.fcFilter = 'fc-up';
      fFcSelect.value = 'fc-up';
      renderB50();
      setFeedback('已套用篩選：僅 FC 以上（FC / FC+ / AP / AP+）B50。');
    });

    presetMasBtn.addEventListener('click', () => {
      resetB50Filters();
      b50FilterState.difficulties = ['master'];
      const masCb = diffCheckboxes.get('master');
      if (masCb) masCb.checked = true;
      renderB50();
      setFeedback('已套用篩選：僅 MASTER 難度 B50。');
    });

    fFcSelect.addEventListener('change', () => {
      b50FilterState.fcFilter = fFcSelect.value;
      renderB50();
    });
    fKwInput.addEventListener('input', () => {
      b50FilterState.keyword = fKwInput.value;
      renderB50();
    });
    fCatSelect.addEventListener('change', () => {
      b50FilterState.category = fCatSelect.value;
      renderB50();
    });
    fTypeSelect.addEventListener('change', () => {
      b50FilterState.chartType = fTypeSelect.value;
      renderB50();
    });
    fMinConstInput.addEventListener('input', () => {
      b50FilterState.minConst = fMinConstInput.value;
      renderB50();
    });
    fMaxConstInput.addEventListener('input', () => {
      b50FilterState.maxConst = fMaxConstInput.value;
      renderB50();
    });
    fMinBpmInput.addEventListener('input', () => {
      b50FilterState.minBpm = fMinBpmInput.value;
      renderB50();
    });
    fMaxBpmInput.addEventListener('input', () => {
      b50FilterState.maxBpm = fMaxBpmInput.value;
      renderB50();
    });
    fLayoutSelect.addEventListener('change', () => {
      b50FilterState.layoutMode = fLayoutSelect.value;
      renderB50();
    });
    clearVerChecksBtn.addEventListener('click', () => {
      b50FilterState.versions = [];
      fVerChecks.querySelectorAll('input[type="checkbox"]').forEach((cb) => {
        cb.checked = false;
      });
      renderB50();
    });

    const unsubs = [
      eventBus.on('settings:changed', () => {
        if (!isMounted) return;
        syncControls();
        refreshSheetPicker();
        renderB50();
      }),
      eventBus.on('scores:updated', () => {
        if (!isMounted) return;
        renderB50();
      }),
      eventBus.on('dxdata:loaded', () => {
        if (!isMounted) return;
        dataset = dxdataService.getCachedDataset();
        syncControls();
        refreshSheetPicker();
        renderB50();
      }),
      eventBus.on('favorites:updated', () => {
        if (isMounted && b50FilterState.category === '__FAVORITES__') renderB50();
      }),
      eventBus.on('songmeta:updated', () => {
        if (isMounted && b50FilterState.keyword.trim()) renderB50();
      }),
    ];

    activeCleanup = () => {
      isMounted = false;
      closeExportDialog();
      unsubs.forEach((off) => off());
    };

    syncControls();
    songMetaService.load();
    ensureDatasetLoaded();
  },

  unmount() {
    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }
  },
};
