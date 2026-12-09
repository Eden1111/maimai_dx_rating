import { SITE_CONFIG } from '../../js/config/siteConfig.js';
import { dxdataService } from '../../js/services/dxdataService.js';
import { settingsStore } from '../../js/services/settingsStore.js';
import { scoresStore } from '../../js/services/scoresStore.js';
import {
  buildMobileBookmarkletCode,
  DESKTOP_CONSOLE_SCRIPT,
} from '../../js/utils/maimaiNetExtractor.js';

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function formatDateForFilename() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`;
}

function formatTimestamp(ms) {
  if (!ms) return '-';
  try {
    return new Date(ms).toLocaleString('zh-TW', { hour12: false });
  } catch {
    return '-';
  }
}

const JSON_SCHEMA_EXAMPLE = `{
  "schemaVersion": "1.1.0",
  "player": { "name": "Eden", "rating": 13924 },
  "records": [
    {
      "songId": "PANDORA PARADOXXX",
      "type": "std",
      "difficulty": "master",
      "achievement": 100.5210,
      "fcStatus": "ap",
      "playCount": 12
    }
  ]
}`;

let activeCleanup = null;

export const dataTransferModule = {
  id: 'data-transfer',
  title: '成績匯入匯出',
  route: '/data-transfer',
  category: SITE_CONFIG.categories.DATA,
  description: '本機 JSON 成績檔案匯出備份、匯入還原、範例測試資料載入與曲庫快取管理。',
  status: 'active',
  showInNav: true,
  order: 30,

  mount(container, { eventBus }) {
    let isMounted = true;
    let dataset = dxdataService.getCachedDataset();

    const pageEl = createEl('div', 'wf-page');

    // 1. 頁首區
    const header = createEl('header', 'wf-section wf-page-header');
    const headerTop = createEl('div', 'wf-page-header-top');
    headerTop.append(
      createEl('span', 'wf-tag', SITE_CONFIG.categories.DATA),
      Object.assign(createEl('a', 'wf-link', '← 返回首頁'), { href: '#/' })
    );
    header.append(
      headerTop,
      createEl('h1', '', '成績匯入匯出與資料管理'),
      createEl(
        'p',
        'wf-meta',
        '所有個人成績皆儲存於本機瀏覽器 localStorage，可隨時匯出 JSON 備份或還原至其他裝置。'
      )
    );

    const statusFeedback = createEl('p', 'wf-meta wf-feedback', '');

    // 2. 兩欄：匯出備份 ＋ 匯入還原
    const twoCol = createEl('div', 'wf-two-col');

    // 左欄：匯出備份
    const exportSection = createEl('section', 'wf-section wf-panel');
    exportSection.append(createEl('h2', '', '匯出成績備份（JSON）'));
    const exportSummary = createEl('p', 'wf-meta', '');

    const exportActions = createEl('div', 'wf-actions');
    const downloadBtn = createEl('button', 'wf-button', '下載 JSON 備份檔');
    downloadBtn.type = 'button';
    const copyBtn = createEl('button', 'wf-button', '複製 JSON 文字');
    copyBtn.type = 'button';
    exportActions.append(downloadBtn, copyBtn);

    const exportPreview = document.createElement('textarea');
    exportPreview.className = 'wf-textarea';
    exportPreview.readOnly = true;
    exportPreview.rows = 10;
    exportPreview.setAttribute('aria-label', '匯出 JSON 預覽');

    exportSection.append(exportSummary, exportActions, exportPreview);

    // 右欄：匯入還原
    const importSection = createEl('section', 'wf-section wf-panel');
    importSection.append(createEl('h2', '', '匯入成績還原（JSON）'));

    const modeField = createEl('label', 'wf-field');
    modeField.append(createEl('span', 'wf-field-label', '匯入處理模式'));
    const modeSelect = document.createElement('select');
    modeSelect.className = 'wf-input';
    modeSelect.innerHTML = `
      <option value="merge-best">合併現有成績（同譜面保留較高達成率與狀態）</option>
      <option value="merge-overwrite">合併現有成績（同譜面以匯入值覆蓋）</option>
      <option value="replace">完全覆蓋（清除現有成績後匯入）</option>
    `;
    modeField.append(modeSelect);

    const fileField = createEl('label', 'wf-field');
    fileField.append(createEl('span', 'wf-field-label', '方式 A：選擇本機 .json 檔案'));
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = '.json,application/json';
    fileInput.className = 'wf-input';
    fileField.append(fileInput);

    const textField = createEl('label', 'wf-field');
    textField.append(createEl('span', 'wf-field-label', '方式 B：直接貼上 JSON 內容'));
    const importTextarea = document.createElement('textarea');
    importTextarea.className = 'wf-textarea';
    importTextarea.rows = 8;
    importTextarea.placeholder = '貼上先前匯出的 JSON 成績內容，或選擇上方檔案自動帶入...';
    textField.append(importTextarea);

    const importActions = createEl('div', 'wf-actions');
    const importBtn = createEl('button', 'wf-button', '點擊匯入');
    importBtn.type = 'button';
    importActions.append(importBtn);

    importSection.append(modeField, fileField, textField, importActions);
    twoCol.append(exportSection, importSection);

    // 3. maimai DX NET 官網獲取個人成績 JSON 教學區（電腦版 Console ＋ 手機／平板書籤小工具）
    const mobileBookmarkletCode = buildMobileBookmarkletCode();
    const isLikelyTouch = window.matchMedia && window.matchMedia('(max-width: 900px)').matches;
    let activeGuideTab = isLikelyTouch ? 'mobile' : 'desktop';

    const guideSection = createEl('section', 'wf-section wf-panel');
    guideSection.append(
      createEl('h2', '', '如何從官網（maimai DX NET）獲取自己的成績 JSON'),
      createEl(
        'p',
        'wf-meta',
        '全程於您自己的瀏覽器內執行，不索取 SEGA ID 帳密或 Cookie，也不傳送資料至第三方伺服器。請依您的裝置切換下方教學：'
      )
    );

    const guideTabBar = createEl('div', 'wf-inline-controls');
    const mobileTabBtn = createEl('button', 'wf-button wf-button-sm', '手機／平板版（書籤小工具 Bookmarklet）');
    mobileTabBtn.type = 'button';
    const desktopTabBtn = createEl('button', 'wf-button wf-button-sm', '電腦版（F12 Console）');
    desktopTabBtn.type = 'button';
    guideTabBar.append(mobileTabBtn, desktopTabBtn);

    // 3A. 手機／平板版面板
    const mobilePane = createEl('div', 'wf-section');

    const mobileIntro = createEl(
      'p',
      'wf-meta wf-notice',
      '手機與平板不需安裝任何外掛 App！只需將下方程式碼存成瀏覽器書籤，登入官網後點一下書籤，畫面頂端即會立即跳出浮動進度條並自動完整抓取（玩家 ID、最近 50 首、全 5 難度最佳成績與所有有遊玩紀錄歌曲的各譜面遊玩次數）。若已遊玩曲目較多可能需等待數十秒至數分鐘，過程可隨時點「略過剩餘遊玩次數，立即輸出」提前完成，最後點「下載 JSON 檔」或「一鍵複製 JSON」貼回本頁匯入。'
    );

    const bmWrap = createEl('div', 'wf-field');
    bmWrap.append(
      createEl(
        'span',
        'wf-field-label',
        '手機／平板書籤小工具程式碼（極短載入器版，不會被手機書籤長度截斷，且日後更新免重貼）'
      )
    );
    const bmTextarea = document.createElement('textarea');
    bmTextarea.className = 'wf-textarea';
    bmTextarea.readOnly = true;
    bmTextarea.rows = 3;
    bmTextarea.value = mobileBookmarkletCode;

    const bmActions = createEl('div', 'wf-actions');
    const copyBmBtn = createEl('button', 'wf-button', '一鍵複製手機／平板書籤程式碼');
    copyBmBtn.type = 'button';
    const testBmLink = createEl('a', 'wf-button', '在本頁測試書籤（iPad 可直接拖到書籤列）');
    testBmLink.href = mobileBookmarkletCode;
    bmActions.append(copyBmBtn, testBmLink);
    const bmHint = createEl(
      'p',
      'wf-meta',
      '成功判定：在官網啟動書籤後 1 秒內，畫面最上方必會跳出白底黑框的「maimai DX 成績匯出小工具」進度視窗。可先點上方「在本頁測試書籤」預覽視窗外觀（在本頁點會正常提示「請先登入官網」）。'
    );
    bmWrap.append(bmTextarea, bmActions, bmHint);

    const mobileTwoCol = createEl('div', 'wf-two-col');

    const iosCard = createEl('div', 'wf-card');
    iosCard.append(createEl('h3', '', 'iPad / iPhone（Safari）使用步驟（推薦）'));
    const iosSteps = document.createElement('ol');
    iosSteps.className = 'wf-guide-steps';
    iosSteps.innerHTML = `
      <li><strong>iPad 最快方法</strong>：在 Safari 開啟「顯示喜好項目列」，直接長按上方「<strong>在本頁測試書籤（iPad 可直接拖到書籤列）</strong>」按鈕拖曳到書籤列即可（可改名為 <code>匯出 maimai 成績</code>）。</li>
      <li><strong>手動加入方法</strong>：先點「<strong>一鍵複製手機／平板書籤程式碼</strong>」→ 點 Safari 分享圖示「<strong>加入書籤</strong>」並命名為 <code>匯出 maimai 成績</code>。</li>
      <li>打開書籤清單 → 點「<strong>編輯</strong>」→ 點選該書籤 → <strong>清空原本網址並貼上複製的 <code>javascript:void(...)</code> 程式碼</strong>（確認開頭是 <code>javascript:</code>、結尾是 <code>(document))</code>，不可有多餘空白或反引號）→ 按完成。</li>
      <li>登入官網（<code>maimaidx-eng.com</code> 或 <code>maimaidx.jp</code>），在登入後任一頁面點書籤「<strong>匯出 maimai 成績</strong>」，畫面頂端立即跳出白底黑框進度條即代表成功啟動！</li>
      <li>待進度達 100% 後（趕時間可隨時點「略過剩餘遊玩次數，立即輸出」），點「<strong>一鍵複製 JSON</strong>」或「<strong>下載 JSON 檔</strong>」，切回本頁上方匯入即可。</li>
    `;
    iosCard.append(iosSteps);

    const androidCard = createEl('div', 'wf-card');
    androidCard.append(createEl('h3', '', 'Android / iPad（Chrome）使用步驟'));
    const androidSteps = document.createElement('ol');
    androidSteps.className = 'wf-guide-steps';
    androidSteps.innerHTML = `
      <li>先點擊上方「<strong>一鍵複製手機／平板書籤程式碼</strong>」（請直接按按鈕複製，避免手動選取多出空白或符號）。</li>
      <li>在 Chrome 任意網頁點「<strong>加入書籤</strong>」→ 點「<strong>編輯</strong>」。</li>
      <li>名稱改為 <code>匯出 maimai 成績</code>，將「<strong>網址</strong>」欄位清空並貼上 <code>javascript:void(...)</code> 程式碼（若出現「網址無效」，請檢查開頭須為 <code>javascript:</code> 且結尾不可多出反引號或空白）後按完成／返回儲存。</li>
      <li>登入官網（<code>maimaidx-eng.com</code> 或 <code>maimaidx.jp</code>）後，<strong>點擊 Chrome 上方網址列並輸入「<code>匯出 maimai</code>」</strong>，點選下拉出現<strong>帶星號（★）的書籤項目</strong>，畫面頂端 1 秒內跳出白底黑框進度條即代表成功！（注意：無論 Android 或 iPad 版 Chrome，都不能從「書籤清單／管理員」點，必須從網址列搜尋點擊；iPad 建議改用 Safari 書籤列更方便）。</li>
      <li>抓取完成後點「<strong>一鍵複製 JSON</strong>」或「<strong>下載 JSON 檔</strong>」，切回本頁上方貼上或選檔「點擊匯入」即可。</li>
    `;
    androidCard.append(androidSteps);

    mobileTwoCol.append(iosCard, androidCard);
    mobilePane.append(mobileIntro, bmWrap, mobileTwoCol);

    // 3B. 電腦版面板
    const desktopPane = createEl('div', 'wf-section');

    const stepsList = document.createElement('ol');
    stepsList.className = 'wf-guide-steps';
    stepsList.innerHTML = `
      <li>
        <strong>登入 maimai DX 官網（maimai DX NET）</strong>：
        國際版請開啟 <code>https://maimaidx-eng.com/</code>；日版請開啟 <code>https://maimaidx.jp/</code> 並使用 SEGA ID 登入。<strong>登入後停留在官網任一頁面即可，不需手動切換不同難度頁面。</strong>
      </li>
      <li>
        <strong>開啟瀏覽器開發者工具 Console（主控台）</strong>：
        在已登入的官網分頁按 <code>F12</code>（或右鍵 → 檢查），切換到 <strong>Console（主控台）</strong> 分頁。若瀏覽器首次貼上程式碼提示禁止貼上，依指示先輸入 <code>allow pasting</code> 後按 Enter 即可。
      </li>
      <li>
        <strong>貼上一次腳本自動抓完全部成績、最近 50 首與遊玩次數</strong>：
        點選下方「一鍵複製全難度擷取腳本」按鈕，貼入 Console 並按 Enter。腳本會自動讀取玩家名稱、最近 50 首遊玩紀錄、<code>BASIC</code>～<code>Re:MASTER</code> 全部 5 個難度與<strong>所有有遊玩紀錄歌曲的各譜面遊玩次數</strong>（若已遊玩曲目較多可能需等待數十秒至數分鐘，Console 會即時顯示進度與預估剩餘時間），完成後自動下載 <code>maimaidx-all-scores.json</code>。
      </li>
      <li>
        <strong>回到本頁一次匯入還原</strong>：
        在上方「匯入成績還原」區塊選取剛剛下載的 <code>maimaidx-all-scores.json</code>，點擊「點擊匯入」即可一次更新全部譜面成績、B50 與成績分析！
      </li>
    `;

    const scriptWrap = createEl('div', 'wf-field');
    scriptWrap.append(
      createEl(
        'span',
        'wf-field-label',
        'maimai DX NET 電腦版 Console 全難度擷取腳本（不傳送任何外部請求）'
      )
    );
    const scriptTextarea = document.createElement('textarea');
    scriptTextarea.className = 'wf-textarea';
    scriptTextarea.readOnly = true;
    scriptTextarea.rows = 10;
    scriptTextarea.value = DESKTOP_CONSOLE_SCRIPT;

    const scriptActions = createEl('div', 'wf-actions');
    const copyScriptBtn = createEl('button', 'wf-button', '一鍵複製全難度擷取腳本');
    copyScriptBtn.type = 'button';
    scriptActions.append(copyScriptBtn);
    scriptWrap.append(scriptTextarea, scriptActions);
    desktopPane.append(stepsList, scriptWrap);

    function syncGuideTabs() {
      const isMobile = activeGuideTab === 'mobile';
      mobilePane.hidden = !isMobile;
      desktopPane.hidden = isMobile;
      mobileTabBtn.classList.toggle('is-active-tab', isMobile);
      desktopTabBtn.classList.toggle('is-active-tab', !isMobile);
      mobileTabBtn.setAttribute('aria-pressed', String(isMobile));
      desktopTabBtn.setAttribute('aria-pressed', String(!isMobile));
    }

    mobileTabBtn.addEventListener('click', () => {
      activeGuideTab = 'mobile';
      syncGuideTabs();
    });
    desktopTabBtn.addEventListener('click', () => {
      activeGuideTab = 'desktop';
      syncGuideTabs();
    });
    syncGuideTabs();

    const schemaDetails = document.createElement('details');
    schemaDetails.className = 'wf-song-item';
    schemaDetails.append(
      createEl('summary', 'wf-song-summary', '檢視本站標準成績 JSON 欄位格式（自製或轉換第三方資料用）— 點擊展開')
    );
    const schemaBody = createEl('div', 'wf-song-sheets');
    schemaBody.append(
      createEl(
        'p',
        'wf-meta',
        '必填欄位：songId（曲名）、type（"dx" 或 "std"）、difficulty（"basic" / "advanced" / "expert" / "master" / "remaster"）、achievement（0～101 數值）；選填：fcStatus、playCount、player、recentPlays。'
      )
    );
    const schemaPre = document.createElement('pre');
    schemaPre.className = 'wf-code-block';
    schemaPre.textContent = JSON_SCHEMA_EXAMPLE;
    schemaBody.append(schemaPre);
    schemaDetails.append(schemaBody);

    const securityNote = createEl(
      'p',
      'wf-meta wf-notice',
      '安全提醒：請勿將 SEGA ID 帳號、密碼或登入 Cookie 提供給來源不明的網站。上述電腦腳本與手機書籤皆僅於您本機瀏覽器讀取當頁資料並產出 JSON，不會連線至任何第三方伺服器。'
    );

    guideSection.append(guideTabBar, mobilePane, desktopPane, schemaDetails, securityNote);

    // 4. 範例測試成績與本機重置
    const sampleSection = createEl('section', 'wf-section wf-panel');
    sampleSection.append(
      createEl('h2', '', '測試資料與本機成績重置'),
      createEl(
        'p',
        'wf-meta',
        '可一鍵載入 55 筆範例成績（涵蓋舊版與現行版，足以填滿 B35＋B15 並具置換空間），便於立即驗證 Rating 試算與匯出還原流程。'
      )
    );
    const sampleActions = createEl('div', 'wf-actions');
    const loadSampleBtn = createEl('button', 'wf-button', '一鍵載入範例測試成績');
    loadSampleBtn.type = 'button';
    const clearScoresBtn = createEl('button', 'wf-button', '清除全部本機成績');
    clearScoresBtn.type = 'button';
    sampleActions.append(loadSampleBtn, clearScoresBtn);
    sampleSection.append(sampleActions);

    // 4. 曲庫快取狀態與階段四自動讀取預留區
    const cacheSection = createEl('section', 'wf-section wf-panel wf-dashed');
    cacheSection.append(createEl('h2', '', '曲庫快取狀態與未來擴充插槽'));
    const cacheInfo = createEl('p', 'wf-meta', '正在檢查曲庫快取狀態...');
    const cacheActions = createEl('div', 'wf-actions');
    const refreshDxBtn = createEl('button', 'wf-button', '強制重新抓取線上曲庫');
    refreshDxBtn.type = 'button';
    const clearCacheBtn = createEl('button', 'wf-button', '清除曲庫 localStorage 快取');
    clearCacheBtn.type = 'button';
    cacheActions.append(refreshDxBtn, clearCacheBtn);
    const stage4Note = createEl(
      'p',
      'wf-meta',
      '[預留插槽] 階段四「自動讀取成績」功能後續將銜接此處，並輸出相同 JSON 格式寫入 scoresStore。'
    );
    cacheSection.append(cacheInfo, cacheActions, stage4Note);

    pageEl.append(header, statusFeedback, twoCol, guideSection, sampleSection, cacheSection);
    container.appendChild(pageEl);

    function setFeedback(text) {
      statusFeedback.textContent = text;
    }

    function syncExportView() {
      const count = scoresStore.count();
      exportSummary.textContent = `目前本機共儲存 ${count} 筆個人成績紀錄。`;
      exportPreview.value = scoresStore.exportJson();
      downloadBtn.disabled = count === 0;
      copyBtn.disabled = count === 0;
      clearScoresBtn.disabled = count === 0;
    }

    function syncCacheView() {
      if (!dataset) {
        cacheInfo.textContent = '曲庫尚未載入，請點擊重新抓取或切換至曲庫頁。';
        return;
      }
      const m = dataset.meta;
      cacheInfo.textContent = `資料來源：${m.sourceLabel}｜曲目數：${dataset.songs.length} 首｜快取儲存模式：${m.storageMode}｜更新時間：${formatTimestamp(m.updatedAt)}${m.warning ? `｜提示：${m.warning}` : ''}`;
    }

    // 匯出事件
    downloadBtn.addEventListener('click', () => {
      const jsonText = scoresStore.exportJson();
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `dx-scores-${formatDateForFilename()}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setFeedback(`已下載 JSON 備份檔（共 ${scoresStore.count()} 筆成績）。`);
    });

    copyBtn.addEventListener('click', async () => {
      const jsonText = scoresStore.exportJson();
      try {
        await navigator.clipboard.writeText(jsonText);
        setFeedback('已複製 JSON 備份內容到剪貼簿。');
      } catch {
        exportPreview.select();
        document.execCommand('copy');
        setFeedback('已複製 JSON 備份內容。');
      }
    });

    // 檔案選取自動讀入 textarea
    fileInput.addEventListener('change', () => {
      const file = fileInput.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        importTextarea.value = String(reader.result || '');
        setFeedback(`已讀取檔案「${file.name}」，請確認匯入模式後點擊「點擊匯入」。`);
      };
      reader.onerror = () => {
        setFeedback('讀取檔案失敗，請確認檔案權限或改用貼上文字方式匯入。');
      };
      reader.readAsText(file, 'utf-8');
    });

    importBtn.addEventListener('click', () => {
      const raw = importTextarea.value.trim();
      if (!raw) {
        setFeedback('請先選擇 JSON 檔案或貼上 JSON 內容。');
        return;
      }
      const res = scoresStore.importJson(raw, modeSelect.value);
      if (!res.ok) {
        setFeedback(res.error || '匯入失敗');
        return;
      }
      const playerMsg = res.playerName ? `（玩家：${res.playerName}）` : '';
      const recentMsg = res.recentCount ? `、最近遊玩紀錄 ${res.recentCount} 筆` : '';
      setFeedback(
        `匯入完成${playerMsg}：新增 ${res.addedCount} 筆、更新 ${res.updatedCount} 筆、略過 ${res.skippedCount} 筆，目前本機共 ${res.totalCount} 筆成績${recentMsg}。`
      );
      fileInput.value = '';
    });

    copyBmBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(mobileBookmarkletCode);
        setFeedback('已複製手機／平板書籤程式碼（javascript:...），請依下方步驟貼入瀏覽器書籤網址欄。');
      } catch {
        bmTextarea.select();
        document.execCommand('copy');
        setFeedback('已複製手機／平板書籤程式碼。');
      }
    });

    copyScriptBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(DESKTOP_CONSOLE_SCRIPT);
        setFeedback('已複製電腦版全難度擷取腳本，請至已登入的 maimai DX NET 任一頁面 Console 貼上執行。');
      } catch {
        scriptTextarea.select();
        document.execCommand('copy');
        setFeedback('已複製電腦版全難度擷取腳本。');
      }
    });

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
          syncCacheView();
          setFeedback(
            `已載入 ${res.totalCount} 筆範例測試成績（舊版 ${res.oldCount} 筆、現行版 ${res.newCount} 筆），可前往「Rating 試算」檢視 B50 結果。`
          );
        }
      } catch (error) {
        if (isMounted) setFeedback(`載入範例成績失敗：${error.message}`);
      } finally {
        if (isMounted) loadSampleBtn.disabled = false;
      }
    });

    clearScoresBtn.addEventListener('click', () => {
      if (!window.confirm('確定要清除本機儲存的所有個人成績嗎？建議先匯出 JSON 備份。')) {
        return;
      }
      scoresStore.clearAll();
      setFeedback('已清除全部本機成績紀錄。');
    });

    refreshDxBtn.addEventListener('click', async () => {
      refreshDxBtn.disabled = true;
      cacheInfo.textContent = '正在重新抓取線上曲庫...';
      try {
        dataset = await dxdataService.load({ forceRefresh: true });
        if (isMounted) {
          syncCacheView();
          setFeedback(`曲庫重新載入完成（來源：${dataset.meta.sourceLabel}）。`);
        }
      } catch (error) {
        if (isMounted) setFeedback(`重新抓取失敗：${error.message}`);
      } finally {
        if (isMounted) refreshDxBtn.disabled = false;
      }
    });

    clearCacheBtn.addEventListener('click', () => {
      dxdataService.clearCache();
      dataset = null;
      syncCacheView();
      setFeedback('已清除曲庫 localStorage 快取，下次開啟曲庫或點擊重新抓取時將重新取得資料。');
    });

    const unsubs = [
      eventBus.on('scores:updated', () => {
        if (isMounted) syncExportView();
      }),
      eventBus.on('dxdata:loaded', () => {
        if (!isMounted) return;
        dataset = dxdataService.getCachedDataset();
        syncCacheView();
      }),
    ];

    activeCleanup = () => {
      isMounted = false;
      unsubs.forEach((off) => off());
    };

    syncExportView();
    if (dataset) {
      syncCacheView();
    } else {
      dxdataService
        .load()
        .then((loaded) => {
          if (!isMounted) return;
          dataset = loaded;
          syncCacheView();
        })
        .catch(() => {
          if (isMounted) syncCacheView();
        });
    }
  },

  unmount() {
    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }
  },
};
