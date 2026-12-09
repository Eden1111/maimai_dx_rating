/**
 * maimai DX NET 官網成績擷取腳本集中管理模組
 * - 提供電腦版（F12 Console，含詳細註解與 Console 進度輸出）
 * - 提供手機／平板版（約 280 字極短 Bookmarklet 載入器，動態載入本站靜態檔案 bookmarklet-runner.js，
 *   徹底避開 iPad Safari / Android Chrome 書籤網址長度上限與截斷問題，且未來更新免重貼書籤）
 */

export const DESKTOP_CONSOLE_SCRIPT = `(async () => {
  window.__stopDxPlayCount = false;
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
        const trackMatch = (subSpans[0] || '').match(/TRACK\\s*0?(\\d+)/i);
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

  // 3. 讀取 musicDetail 抓取「所有有遊玩紀錄歌曲」的各譜面遊玩次數（優先順序：最近 50 首 -> 最高達成率）
  const recentSongSet = new Set(recentPlays.map((p) => \`\${p.songId}::\${p.type}\`));
  const detailTargets = [...idxBySongKey.entries()]
    .sort((a, b) => {
      const aRecent = recentSongSet.has(a[0]) ? 1 : 0;
      const bRecent = recentSongSet.has(b[0]) ? 1 : 0;
      if (bRecent !== aRecent) return bRecent - aRecent;
      return b[1].maxAcc - a[1].maxAcc;
    });

  let playCountFetchedSongs = 0;
  if (detailTargets.length > 0) {
    console.log(\`[遊玩次數] 準備抓取全部 \${detailTargets.length} 首有遊玩紀錄歌曲的各難度遊玩次數（預估約需 \${Math.ceil(detailTargets.length * 0.32)} 秒；若要中途停止並立即輸出已抓到的部分，可輸入 __stopDxPlayCount = true）...\`);
    const diffClassList = [
      ['basic', 'music_basic_score_back'],
      ['advanced', 'music_advanced_score_back'],
      ['expert', 'music_expert_score_back'],
      ['master', 'music_master_score_back'],
      ['remaster', 'music_remaster_score_back'],
    ];
    const tStart = Date.now();
    for (let i = 0; i < detailTargets.length; i++) {
      if (window.__stopDxPlayCount) {
        console.warn(\`[遊玩次數] 使用者已中止，提前結束於 \${i} / \${detailTargets.length} 首。\`);
        break;
      }
      const [, info] = detailTargets[i];
      const detailUrl = \`/maimai-mobile/record/musicDetail/?idx=\${encodeURIComponent(info.idx)}\`;
      try {
        let dRes = await fetch(detailUrl, { credentials: 'include' });
        if (!dRes.ok) {
          await sleep(800);
          dRes = await fetch(detailUrl, { credentials: 'include' });
        }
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
          playCountFetchedSongs++;
        }
      } catch {}
      if ((i + 1) % 10 === 0 || i === detailTargets.length - 1) {
        const avgMs = (Date.now() - tStart) / (i + 1);
        const etaSec = Math.max(0, Math.ceil(((detailTargets.length - i - 1) * avgMs) / 1000));
        console.log(\`  -> 遊玩次數進度：\${i + 1} / \${detailTargets.length}（預估剩餘約 \${etaSec} 秒）\`);
      }
      if (i < detailTargets.length - 1 && !window.__stopDxPlayCount) await sleep(180);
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
  console.log(\`[maimai DX NET 全部完成] 玩家：\${playerName || '未讀取'}｜最佳成績 \${records.length} 筆｜遊玩次數 \${playCountFetchedSongs}/\${detailTargets.length} 首｜最近紀錄 \${recentPlays.length} 筆，已自動下載 maimaidx-all-scores.json！\`);
})();`;

const DEFAULT_BOOKMARKLET_RUNNER_URL =
  'https://eden1111.github.io/maimai_dx_rating/bookmarklet-runner.js';

/**
 * 取得 bookmarklet-runner.js 的 HTTPS 網址
 * （本機開發環境自動指向 GitHub Pages HTTPS 網址，避免在官網 HTTPS 頁面觸發 Mixed Content）
 */
export function resolveBookmarkletRunnerUrl() {
  try {
    if (
      typeof window !== 'undefined' &&
      window.location &&
      window.location.protocol === 'https:'
    ) {
      return new URL('bookmarklet-runner.js', window.location.href).href;
    }
  } catch {}
  return DEFAULT_BOOKMARKLET_RUNNER_URL;
}

/**
 * 產生極短（約 260 字）的純 ASCII 書籤載入器（Bookmarklet）
 * - 避開 iPad Safari / iCloud 書籤同步與 Android Chrome 書籤網址長度截斷上限
 * - 動態載入本站靜態腳本 bookmarklet-runner.js，未來更新腳本無須重新複製書籤
 * - 若因網路或瀏覽器外掛阻擋載入失敗，會直接跳出 alert() 提醒，不會靜默無反應
 */
export function buildMobileBookmarkletCode(runnerUrl = resolveBookmarkletRunnerUrl()) {
  const safeUrl = String(runnerUrl || DEFAULT_BOOKMARKLET_RUNNER_URL).replace(/'/g, '');
  const loader =
    `void((function(d){var s=d.createElement('script');` +
    `s.src='${safeUrl}?t='+Date.now();` +
    `s.onerror=function(){alert('maimai DX 匯出腳本載入失敗，請檢查網路連線或停用廣告阻擋後再試。');};` +
    `(d.body||d.documentElement).appendChild(s);})(document));`;
  const encoded = encodeURI(loader)
    .replace(/#/g, '%23')
    .replace(/\?/g, '%3F');
  return `javascript:${encoded}`;
}
