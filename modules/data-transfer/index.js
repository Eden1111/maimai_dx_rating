import { SITE_CONFIG } from '../../js/config/siteConfig.js';
import { dxdataService } from '../../js/services/dxdataService.js';
import { settingsStore } from '../../js/services/settingsStore.js';
import { scoresStore } from '../../js/services/scoresStore.js';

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

/**
 * 供使用者於已登入之 maimai DX NET 任一頁面（F12 Console）手動執行的全難度一次擷取腳本
 * 會自動讀取：
 * 1. 玩家名稱與官方 Rating（/maimai-mobile/home/）
 * 2. 最近 50 首遊玩紀錄（/maimai-mobile/record/，含 TRACK 01~04 與時間）
 * 3. 全部 5 個難度最佳成績（BASIC ～ Re:MASTER）
 * 4. 各譜面遊玩次數（透過 /maimai-mobile/record/musicDetail/?idx=...，預設優先抓取最近遊玩與高達成率前 100 首曲目；可將 MAX_PLAYCOUNT_SONGS 改為 Infinity 抓取全曲庫）
 */
const MAIMAI_NET_CONSOLE_SCRIPT = `(async () => {
  const MAX_PLAYCOUNT_SONGS = 100; // 若要抓取全曲庫所有譜面的遊玩次數，請改為 Infinity（耗時較久）
  const diffs = [
    { code: 0, key: 'basic', label: 'BASIC' },
    { code: 1, key: 'advanced', label: 'ADVANCED' },
    { code: 2, key: 'expert', label: 'EXPERT' },
    { code: 3, key: 'master', label: 'MASTER' },
    { code: 4, key: 'remaster', label: 'Re:MASTER' },
  ];
  const recordMap = new Map();
  const idxBySongKey = new Map();
  const recentPlays = [];
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const parseFcFromImgs = (imgs) =>
    imgs.some((s) => s.includes('_app') || s.includes('icon_app')) ? 'ap+' :
    imgs.some((s) => s.includes('_ap') || s.includes('icon_ap')) ? 'ap' :
    imgs.some((s) => s.includes('_fcp') || s.includes('icon_fcp')) ? 'fc+' :
    imgs.some((s) => s.includes('_fc') || s.includes('icon_fc')) ? 'fc' : '';

  let playerName = document.querySelector('.name_block')?.textContent?.trim() || '';
  let officialRating = parseInt(document.querySelector('.rating_block')?.textContent?.trim() || '0', 10) || 0;
  try {
    const homeRes = await fetch('/maimai-mobile/home/', { credentials: 'include' });
    if (homeRes.ok) {
      const homeHtml = await homeRes.text();
      const homeDoc = new DOMParser().parseFromString(homeHtml, 'text/html');
      const nameFromHome = homeDoc.querySelector('.name_block')?.textContent?.trim();
      const rtFromHome = parseInt(homeDoc.querySelector('.rating_block')?.textContent?.trim() || '0', 10);
      if (nameFromHome) playerName = nameFromHome;
      if (rtFromHome > 0) officialRating = rtFromHome;
    }
  } catch {}

  console.log(\`[maimai DX NET] 玩家：\${playerName || '未讀取'}｜開始擷取最近 50 首紀錄與全難度成績...\`);

  // 1. 擷取最近 50 首遊玩紀錄（/maimai-mobile/record/）
  try {
    const recRes = await fetch('/maimai-mobile/record/', { credentials: 'include' });
    if (recRes.ok) {
      const recHtml = await recRes.text();
      const recDoc = new DOMParser().parseFromString(recHtml, 'text/html');
      const logBlocks = recDoc.querySelectorAll('.p_10.t_l.f_0.v_b');
      logBlocks.forEach((box) => {
        const top = box.querySelector('.playlog_top_container');
        if (!top) return;
        const diffSrc = top.querySelector('img.playlog_diff')?.getAttribute('src') || '';
        const difficulty =
          diffSrc.includes('remaster') ? 'remaster' :
          diffSrc.includes('master') ? 'master' :
          diffSrc.includes('expert') ? 'expert' :
          diffSrc.includes('advanced') ? 'advanced' :
          diffSrc.includes('basic') ? 'basic' :
          diffSrc.includes('utage') ? 'utage' : '';
        const subSpans = [...top.querySelectorAll('.sub_title span')].map((s) => s.textContent.trim());
        const trackMatch = (subSpans[0] || '').match(/TRACK\s*0?(\d+)/i);
        const trackNo = trackMatch ? parseInt(trackMatch[1], 10) : null;
        const playedAt = subSpans[1] || '';

        const titleNode = box.querySelector('.basic_block .m_5.p_5.p_l_10.f_13') || box.querySelector('.basic_block .f_13');
        let songId = '';
        if (titleNode) {
          const clone = titleNode.cloneNode(true);
          clone.querySelectorAll('span, img, div').forEach((n) => n.remove());
          songId = clone.textContent.trim();
        }
        const scoreText = box.querySelector('.playlog_achievement_txt')?.textContent?.trim() || '';
        const achievement = parseFloat(scoreText.replace('%', ''));
        if (!songId || !difficulty || Number.isNaN(achievement)) return;

        const kindSrc = box.querySelector('img.playlog_music_kind_icon')?.getAttribute('src') || '';
        const type =
          difficulty === 'utage' || kindSrc.includes('utage') ? 'utage' :
          kindSrc.includes('music_standard') ? 'std' : 'dx';
        const imgs = [...box.querySelectorAll('img')].map((img) => img.getAttribute('src') || '');
        const fcStatus = parseFcFromImgs(imgs);
        const isNewRecord = Boolean(box.querySelector('img.playlog_achievement_newrecord'));

        recentPlays.push({ songId, type, difficulty, achievement, fcStatus, trackNo, playedAt, isNewRecord });
      });
      console.log(\`[最近紀錄] 已擷取 \${recentPlays.length} 首最近遊玩紀錄\`);
    }
  } catch (e) {
    console.warn('[最近紀錄] 讀取失敗:', e);
  }

  // 2. 擷取 5 種難度全部最佳成績與 musicDetail idx
  for (let i = 0; i < diffs.length; i++) {
    const d = diffs[i];
    console.log(\`[\${i + 1}/5] 正在讀取 \${d.label}...\`);
    const url = \`/maimai-mobile/record/musicGenre/search/?genre=99&diff=\${d.code}\`;
    const res = await fetch(url, { credentials: 'include' });
    if (!res.ok) {
      console.warn(\`[略過] \${d.label} 讀取失敗（HTTP \${res.status}）\`);
      continue;
    }
    const html = await res.text();
    const doc = new DOMParser().parseFromString(html, 'text/html');
    const blocks = doc.querySelectorAll('[class*="music_"][class*="_score_back"]');
    let diffCount = 0;
    blocks.forEach((el) => {
      const titleEl = el.querySelector('.music_name_block');
      const scoreEl = [...el.querySelectorAll('.music_score_block')].find((n) => n.textContent.includes('%'));
      if (!titleEl || !scoreEl) return;
      const songId = titleEl.textContent.trim();
      const achievement = parseFloat(scoreEl.textContent.replace('%', '').trim());
      if (!songId || Number.isNaN(achievement)) return;
      const parent = el.parentElement;
      const kindImg =
        el.querySelector('img[src*="music_standard"], img[src*="music_dx"]') ||
        parent?.querySelector(':scope > img[src*="music_standard"], :scope > img[src*="music_dx"]') ||
        el.querySelector('img.music_kind_icon') ||
        parent?.querySelector('img.music_kind_icon');
      const kindSrc = kindImg?.getAttribute('src') || '';
      const isStd = kindSrc.includes('music_standard') || el.closest('#sta') !== null;
      const type = isStd ? 'std' : 'dx';
      const imgs = [...el.querySelectorAll('img')].map((img) => img.getAttribute('src') || '');
      const fcStatus = parseFcFromImgs(imgs);
      const mapKey = \`\${songId}::\${type}::\${d.key}\`;
      const prev = recordMap.get(mapKey);
      if (!prev || achievement > prev.achievement) {
        recordMap.set(mapKey, { songId, type, difficulty: d.key, achievement, fcStatus });
      }
      const idxVal = el.querySelector('input[name="idx"]')?.value || parent?.querySelector('input[name="idx"]')?.value || '';
      if (idxVal) {
        const songTypeKey = \`\${songId}::\${type}\`;
        if (!idxBySongKey.has(songTypeKey)) {
          idxBySongKey.set(songTypeKey, { idx: idxVal, songId, type, maxAcc: achievement });
        } else {
          const cur = idxBySongKey.get(songTypeKey);
          if (achievement > cur.maxAcc) cur.maxAcc = achievement;
        }
      }
      diffCount++;
    });
    console.log(\`  -> \${d.label} 完成，取得 \${diffCount} 筆\`);
    if (i < diffs.length - 1) await sleep(300);
  }

  // 3. 讀取 musicDetail 抓取各譜面遊玩次數（優先處理最近 50 首出現過的歌曲與高分曲）
  const recentSongSet = new Set(recentPlays.map((p) => \`\${p.songId}::\${p.type}\`));
  const detailTargets = [...idxBySongKey.entries()]
    .sort((a, b) => {
      const aRecent = recentSongSet.has(a[0]) ? 1 : 0;
      const bRecent = recentSongSet.has(b[0]) ? 1 : 0;
      if (bRecent !== aRecent) return bRecent - aRecent;
      return b[1].maxAcc - a[1].maxAcc;
    })
    .slice(0, MAX_PLAYCOUNT_SONGS);

  if (detailTargets.length > 0) {
    console.log(\`[遊玩次數] 準備抓取 \${detailTargets.length} 首曲目的各難度遊玩次數（約需 \${Math.ceil(detailTargets.length * 0.25)} 秒）...\`);
    const diffClassList = [
      ['basic', 'music_basic_score_back'],
      ['advanced', 'music_advanced_score_back'],
      ['expert', 'music_expert_score_back'],
      ['master', 'music_master_score_back'],
      ['remaster', 'music_remaster_score_back'],
    ];
    for (let i = 0; i < detailTargets.length; i++) {
      const [, info] = detailTargets[i];
      try {
        const dRes = await fetch(\`/maimai-mobile/record/musicDetail/?idx=\${encodeURIComponent(info.idx)}\`, { credentials: 'include' });
        if (dRes.ok) {
          const dHtml = await dRes.text();
          const dDoc = new DOMParser().parseFromString(dHtml, 'text/html');
          diffClassList.forEach(([diffKey, clsName]) => {
            dDoc.querySelectorAll(\`.\${clsName}\`).forEach((blk) => {
              const pcMatch = blk.textContent.match(/(?:PLAY\\s*COUNT|プレイ回数)\\D*(\\d+)/i);
              if (!pcMatch) return;
              const playCount = parseInt(pcMatch[1], 10);
              if (!Number.isFinite(playCount)) return;
              const rec = recordMap.get(\`\${info.songId}::\${info.type}::\${diffKey}\`);
              if (rec) rec.playCount = playCount;
            });
          });
        }
      } catch {}
      if ((i + 1) % 20 === 0 || i === detailTargets.length - 1) {
        console.log(\`  -> 遊玩次數進度：\${i + 1} / \${detailTargets.length}\`);
      }
      if (i < detailTargets.length - 1) await sleep(220);
    }
  }

  const records = [...recordMap.values()];
  if (records.length === 0) {
    console.warn('[maimai DX NET] 未擷取到任何成績，請確認您已登入 maimai DX NET 官網分頁。');
    return;
  }
  const payload = JSON.stringify({
    schemaVersion: '1.1.0',
    exportedAt: new Date().toISOString(),
    source: 'maimaidx-net-console-all',
    player: { name: playerName, rating: officialRating },
    records,
    recentPlays: recentPlays.slice(0, 50),
  }, null, 2);
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'maimaidx-all-scores.json';
  a.click();
  console.log(\`[maimai DX NET 全部完成] 玩家：\${playerName || '未讀取'}｜最佳成績 \${records.length} 筆｜最近紀錄 \${recentPlays.length} 筆，已自動下載 maimaidx-all-scores.json！\`);
})();`;

const JSON_SCHEMA_EXAMPLE = `{
  "schemaVersion": "1.0.0",
  "records": [
    {
      "songId": "PANDORA PARADOXXX",
      "type": "std",
      "difficulty": "master",
      "achievement": 100.5210,
      "fcStatus": "ap"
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
    const importBtn = createEl('button', 'wf-button', '執行匯入還原');
    importBtn.type = 'button';
    importActions.append(importBtn);

    importSection.append(modeField, fileField, textField, importActions);
    twoCol.append(exportSection, importSection);

    // 3. maimai DX NET 官網獲取個人成績 JSON 教學區
    const guideSection = createEl('section', 'wf-section wf-panel');
    guideSection.append(
      createEl('h2', '', '如何從官網（maimai DX NET）獲取自己的成績 JSON'),
      createEl(
        'p',
        'wf-meta',
        '本階段（階段二）採用純前端手動匯入方式，不會索取您的 SEGA ID 帳密或 Cookie。請依以下步驟在自己的瀏覽器從官網匯出成績 JSON 後，再到上方匯入還原：'
      )
    );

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
        <strong>貼上一次腳本自動抓完全部 5 種難度</strong>：
        點選下方「一鍵複製全難度擷取腳本」按鈕，貼入 Console 並按 Enter。腳本會自動依序讀取 <code>BASIC</code>、<code>ADVANCED</code>、<code>EXPERT</code>、<code>MASTER</code>、<code>Re:MASTER</code> 所有已遊玩譜面成績（約需 2～5 秒），完成後自動下載成單一檔案 <code>maimaidx-all-scores.json</code>。
      </li>
      <li>
        <strong>回到本頁一次匯入還原</strong>：
        在上方「匯入成績還原」區塊選取剛剛下載的 <code>maimaidx-all-scores.json</code>，點擊「執行匯入還原」即可一次更新全部譜面成績與 B50！
      </li>
    `;

    const scriptWrap = createEl('div', 'wf-field');
    scriptWrap.append(
      createEl(
        'span',
        'wf-field-label',
        'maimai DX NET 全難度一次擷取腳本（僅同網域讀取您已登入的 5 個難度成績頁並於本機下載 JSON，不傳送任何外部請求）'
      )
    );
    const scriptTextarea = document.createElement('textarea');
    scriptTextarea.className = 'wf-textarea';
    scriptTextarea.readOnly = true;
    scriptTextarea.rows = 10;
    scriptTextarea.value = MAIMAI_NET_CONSOLE_SCRIPT;

    const scriptActions = createEl('div', 'wf-actions');
    const copyScriptBtn = createEl('button', 'wf-button', '一鍵複製全難度擷取腳本');
    copyScriptBtn.type = 'button';
    scriptActions.append(copyScriptBtn);
    scriptWrap.append(scriptTextarea, scriptActions);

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
        '必填欄位：songId（曲名）、type（"dx" 或 "std"）、difficulty（"basic" / "advanced" / "expert" / "master" / "remaster"）、achievement（0～101 數值）；選填：fcStatus（"" / "fc" / "fc+" / "ap" / "ap+"）。'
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
      '安全提醒：請勿將 SEGA ID 帳號、密碼或登入 Cookie 提供給來源不明的網站。上述腳本僅在您本機瀏覽器讀取當頁 HTML 並下載為 JSON 檔案，不會連線至任何第三方伺服器。'
    );

    guideSection.append(stepsList, scriptWrap, schemaDetails, securityNote);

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
        setFeedback(`已讀取檔案「${file.name}」，請確認匯入模式後點擊「執行匯入還原」。`);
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

    copyScriptBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(MAIMAI_NET_CONSOLE_SCRIPT);
        setFeedback('已複製全難度一次擷取腳本，請至已登入的 maimai DX NET 任一頁面 Console 貼上執行。');
      } catch {
        scriptTextarea.select();
        document.execCommand('copy');
        setFeedback('已複製全難度一次擷取腳本。');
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
