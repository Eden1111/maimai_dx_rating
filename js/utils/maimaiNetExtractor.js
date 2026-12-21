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
    imgs.some((s) => /icon_app\.png/i.test(s)) ? 'ap+' :
    imgs.some((s) => /icon_ap\.png/i.test(s)) ? 'ap' :
    imgs.some((s) => /icon_fcp\.png/i.test(s)) ? 'fc+' :
    imgs.some((s) => /icon_fc\.png/i.test(s)) ? 'fc' : '';
  const parseFsFromImgs = (imgs) =>
    imgs.some((s) => /icon_(?:fdxp|fsdp)\.png/i.test(s)) ? 'fdx+' :
    imgs.some((s) => /icon_(?:fdx|fsd)\.png/i.test(s)) ? 'fdx' :
    imgs.some((s) => /icon_fsp\.png/i.test(s)) ? 'fs+' :
    imgs.some((s) => /icon_fs\.png/i.test(s)) ? 'fs' : '';
  const parseDxStarsFromImgs = (imgs) => {
    for (const s of imgs) {
      const m = s.match(/dxstar_([1-5])\.png/i);
      if (m) return parseInt(m[1], 10);
    }
    return null;
  };
  const calcDxStars = (sc, max) => {
    if (!max || max < 30 || sc < 0 || sc > max) return null;
    const r = sc / max;
    return r >= 0.97 ? 5 : r >= 0.95 ? 4 : r >= 0.93 ? 3 : r >= 0.90 ? 2 : r >= 0.85 ? 1 : 0;
  };

  const toAbsUrl = (u) => {
    if (!u) return '';
    try { return new URL(u, location.origin).href; } catch { return ''; }
  };
  const imgUrlToDataUrl = async (url, maxWidth = 0, mime = 'image/png', quality = 0.88) => {
    const abs = toAbsUrl(url);
    if (!abs) return '';
    try {
      const res = await fetch(abs, { credentials: 'include' });
      if (!res.ok) return '';
      const blob = await res.blob();
      if (!maxWidth) {
        return await new Promise((resolve) => {
          const fr = new FileReader();
          fr.onload = () => resolve(typeof fr.result === 'string' ? fr.result : '');
          fr.onerror = () => resolve('');
          fr.readAsDataURL(blob);
        });
      }
      const objUrl = URL.createObjectURL(blob);
      try {
        const img = await new Promise((resolve, reject) => {
          const el = new Image();
          el.onload = () => resolve(el);
          el.onerror = reject;
          el.src = objUrl;
        });
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) return '';
        const scale = w > maxWidth ? maxWidth / w : 1;
        const cv = document.createElement('canvas');
        cv.width = Math.max(1, Math.round(w * scale));
        cv.height = Math.max(1, Math.round(h * scale));
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        return cv.toDataURL(mime, quality);
      } finally {
        URL.revokeObjectURL(objUrl);
      }
    } catch {
      return '';
    }
  };
  const parseTrophyRarity = (doc) => {
    const cls = doc.querySelector('.trophy_block')?.className || '';
    if (/rainbow/i.test(cls)) return 'rainbow';
    if (/gold/i.test(cls)) return 'gold';
    if (/silver/i.test(cls)) return 'silver';
    if (/bronze/i.test(cls)) return 'bronze';
    return 'normal';
  };

  let playerName = document.querySelector('.name_block')?.textContent?.trim() || '';
  let officialRating = parseInt(document.querySelector('.rating_block')?.textContent?.trim() || '0', 10) || 0;
  const playerCollection = {
    trophyText: '',
    trophyRarity: 'normal',
    iconDataUrl: '',
    plateDataUrl: '',
    frameDataUrl: '',
    ratingBaseDataUrl: '',
    courseRankDataUrl: '',
    classRankDataUrl: '',
  };
  let iconUrl = '';
  let plateUrl = '';
  let frameUrl = '';
  let ratingBaseUrl = '';
  let courseRankUrl = '';
  let classRankUrl = '';

  try {
    const homeRes = await fetch('/maimai-mobile/home/', { credentials: 'include' });
    if (homeRes.ok) {
      const homeHtml = await homeRes.text();
      const homeDoc = new DOMParser().parseFromString(homeHtml, 'text/html');
      const nameFromHome = homeDoc.querySelector('.name_block')?.textContent?.trim();
      const rtFromHome = parseInt(homeDoc.querySelector('.rating_block')?.textContent?.trim() || '0', 10);
      if (nameFromHome) playerName = nameFromHome;
      if (rtFromHome > 0) officialRating = rtFromHome;
      playerCollection.trophyText =
        homeDoc.querySelector('.trophy_inner_block span')?.textContent?.trim() ||
        homeDoc.querySelector('.trophy_inner_block')?.textContent?.trim() || '';
      playerCollection.trophyRarity = parseTrophyRarity(homeDoc);
      iconUrl =
        homeDoc.querySelector('.basic_block img[src*="/Icon/"]')?.getAttribute('src') ||
        homeDoc.querySelector('img[src*="/Icon/"]')?.getAttribute('src') ||
        homeDoc.querySelector('.basic_block img.w_112')?.getAttribute('src') || '';
      plateUrl = homeDoc.querySelector('img[src*="/Plate/"]')?.getAttribute('src') || '';
      ratingBaseUrl = homeDoc.querySelector('img[src*="rating_base"]')?.getAttribute('src') || '';
      courseRankUrl = homeDoc.querySelector('img[src*="course_rank"]')?.getAttribute('src') || '';
      classRankUrl = homeDoc.querySelector('img[src*="class_rank"]')?.getAttribute('src') || '';
    }
  } catch {}

  try {
    const npRes = await fetch('/maimai-mobile/collection/nameplate/', { credentials: 'include' });
    if (npRes.ok) {
      const npDoc = new DOMParser().parseFromString(await npRes.text(), 'text/html');
      const eqPlate =
        npDoc.querySelector('.see_through_block img[src*="/Plate/"]')?.getAttribute('src') ||
        npDoc.querySelector('img[src*="/Plate/"]')?.getAttribute('src') || '';
      if (eqPlate) plateUrl = eqPlate;
    }
  } catch {}

  try {
    const frRes = await fetch('/maimai-mobile/collection/frame/', { credentials: 'include' });
    if (frRes.ok) {
      const frDoc = new DOMParser().parseFromString(await frRes.text(), 'text/html');
      const eqFrame =
        frDoc.querySelector('.see_through_block img[src*="/Frame/"]')?.getAttribute('src') ||
        frDoc.querySelector('img[src*="/Frame/"]')?.getAttribute('src') || '';
      if (eqFrame) frameUrl = eqFrame;
    }
  } catch {}

  console.log(\`[maimai DX NET] 玩家：\${playerName || '未讀取'}｜稱號：\${playerCollection.trophyText || '無'}｜正在轉換頭像／橫幅／段位素材...\`);
  const [iconD, plateD, frameD, rtBaseD, courseD, classD] = await Promise.all([
    imgUrlToDataUrl(iconUrl, 160, 'image/png'),
    imgUrlToDataUrl(plateUrl, 720, 'image/jpeg', 0.85),
    imgUrlToDataUrl(frameUrl, 720, 'image/jpeg', 0.82),
    imgUrlToDataUrl(ratingBaseUrl, 0),
    imgUrlToDataUrl(courseRankUrl, 0),
    imgUrlToDataUrl(classRankUrl, 0),
  ]);
  playerCollection.iconDataUrl = iconD;
  playerCollection.plateDataUrl = plateD;
  playerCollection.frameDataUrl = frameD;
  playerCollection.ratingBaseDataUrl = rtBaseD;
  playerCollection.courseRankDataUrl = courseD;
  playerCollection.classRankDataUrl = classD;

  console.log(\`[maimai DX NET] 收藏素材就緒（頭像:\${iconD ? '有' : '無'}｜橫幅:\${plateD || frameD ? '有' : '無'}｜段位:\${courseD ? '有' : '無'}）｜開始擷取最近 50 首紀錄與全難度成績...\`);

  // 1. 擷取最近 50 首遊玩紀錄（/maimai-mobile/record/）
  try {
    const recRes = await fetch('/maimai-mobile/record/', { credentials: 'include' });
    if (recRes.ok) {
      const recHtml = await recRes.text();
      const recDoc = new DOMParser().parseFromString(recHtml, 'text/html');
      const seenBoxes = new Set();
      recDoc.querySelectorAll('.playlog_top_container').forEach((top) => {
        const box = top.closest('.p_10.t_l.f_0.v_b') || top.parentElement;
        if (!box || seenBoxes.has(box)) return;
        seenBoxes.add(box);

        const diffSrc = (top.querySelector('img.playlog_diff')?.getAttribute('src') || '').toLowerCase();
        const contCls = (
          box.querySelector('[class*="playlog_"][class*="_container"]:not(.playlog_top_container)')?.className || ''
        ).toLowerCase();
        const diffHint = \`\${diffSrc} \${contCls}\`;
        const difficulty =
          /remaster|re_master/.test(diffHint) ? 'remaster' :
          diffHint.includes('master') ? 'master' :
          diffHint.includes('expert') ? 'expert' :
          diffHint.includes('advanced') ? 'advanced' :
          diffHint.includes('basic') ? 'basic' :
          diffHint.includes('utage') ? 'utage' : '';

        const subEl = top.querySelector('.sub_title');
        const subText = subEl?.textContent || top.textContent || '';
        const subSpans = subEl ? [...subEl.querySelectorAll('span')].map((s) => s.textContent.trim()) : [];
        const trackMatch = subText.match(/TRACK\\s*0?(\\d+)/i);
        const trackNo = trackMatch ? parseInt(trackMatch[1], 10) : null;
        const dateMatch = subText.match(/(\\d{4}\\/\\d{1,2}\\/\\d{1,2}\\s+\\d{1,2}:\\d{2})/);
        const playedAt = dateMatch ? dateMatch[1] : (subSpans[1] || '');

        const titleNode =
          box.querySelector('.basic_block.m_5.p_5.p_l_10.f_13') ||
          box.querySelector('.basic_block.f_13') ||
          box.querySelector('.basic_block') ||
          box.querySelector('.music_name_block');
        let songId = '';
        if (titleNode) {
          const clone = titleNode.cloneNode(true);
          clone.querySelectorAll('span, img, div').forEach((n) => n.remove());
          songId = clone.textContent.trim();
          if (!songId) {
            const clone2 = titleNode.cloneNode(true);
            clone2.querySelectorAll('.playlog_level_icon, .playlog_utage_kanji, .music_lv_block, img').forEach((n) => n.remove());
            songId = clone2.textContent.trim();
          }
        }
        const scoreText = (box.querySelector('.playlog_achievement_txt')?.textContent || '').replace(/[\\s%]/g, '');
        const achievement = parseFloat(scoreText);
        if (!songId || !difficulty || Number.isNaN(achievement)) return;

        const kindSrc = (
          box.querySelector('img.playlog_music_kind_icon')?.getAttribute('src') ||
          box.querySelector('img[src*="music_standard"], img[src*="music_dx"], img[src*="music_utage"]')?.getAttribute('src') ||
          ''
        ).toLowerCase();
        const type =
          difficulty === 'utage' || kindSrc.includes('utage') ? 'utage' :
          kindSrc.includes('music_standard') ? 'std' : 'dx';
        const imgs = [...box.querySelectorAll('img')].map((img) => img.getAttribute('src') || '');
        const fcStatus = parseFcFromImgs(imgs);
        const isNewRecord = Boolean(
          box.querySelector('img.playlog_achievement_newrecord, .playlog_achievement_newrecord, img[src*="newrecord"]')
        );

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
      const fsStatus = parseFsFromImgs(imgs);
      const dxStarFromIcon = parseDxStarsFromImgs(imgs);
      const dxEl = [...el.querySelectorAll('.music_score_block')].find((n) => !n.textContent.includes('%'));
      const dxScoreRaw = dxEl ? parseInt(dxEl.textContent.replace(/[^\\d]/g, ''), 10) : NaN;
      const dxScore = Number.isFinite(dxScoreRaw) && dxScoreRaw >= 0 ? dxScoreRaw : null;
      const mapKey = \`\${songId}::\${type}::\${d.key}\`;
      const prev = recordMap.get(mapKey);
      if (!prev || achievement > prev.achievement) {
        const entryObj = { songId, type, difficulty: d.key, achievement, fcStatus };
        if (fsStatus) entryObj.fsStatus = fsStatus;
        if (dxScore !== null) entryObj.dxScore = dxScore;
        if (dxStarFromIcon !== null) entryObj.dxStars = dxStarFromIcon;
        recordMap.set(mapKey, entryObj);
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
              const rec = recordMap.get(\`\${info.songId}::\${info.type}::\${diffKey}\`);
              if (!rec) return;
              const pcMatch = blk.textContent.match(/(?:PLAY\\s*COUNT|プレイ回数)\\D*(\\d+)/i);
              if (pcMatch) {
                const playCount = parseInt(pcMatch[1], 10);
                if (Number.isFinite(playCount)) rec.playCount = playCount;
              }
              const blkImgs = [...blk.querySelectorAll('img')].map((im) => im.getAttribute('src') || '');
              const starFromBlk = parseDxStarsFromImgs(blkImgs);
              if (starFromBlk !== null) rec.dxStars = starFromBlk;
              const dxImg = blk.querySelector('img[src*="deluxscore"]');
              const dxScopeText = (dxImg?.parentElement?.textContent || blk.textContent || '')
                .replace(/\\b\\d{4}\\s*\\/\\s*\\d{1,2}\\s*\\/\\s*\\d{1,2}\\b/g, ' ');
              const ratioMatches = [...dxScopeText.matchAll(/(\\d[\\d,]*)\\s*\\/\\s*(\\d[\\d,]*)/g)];
              for (const rm of ratioMatches) {
                const sc = parseInt(rm[1].replace(/,/g, ''), 10);
                const mx = parseInt(rm[2].replace(/,/g, ''), 10);
                if (Number.isFinite(sc) && Number.isFinite(mx) && mx >= 30 && sc >= 0 && sc <= mx) {
                  rec.dxScore = sc;
                  if (starFromBlk === null) {
                    const st = calcDxStars(sc, mx);
                    if (st !== null) rec.dxStars = st;
                  }
                  break;
                }
              }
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
    schemaVersion: '1.2.0',
    exportedAt: new Date().toISOString(),
    source: 'maimaidx-net-console-all',
    player: { name: playerName, rating: officialRating, ...playerCollection },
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
 * 產生極短（約 240 字）的純 ASCII 書籤載入器（Bookmarklet）
 * - 無長串中文編碼、無裸露 # / ? / 空白，相容 iPad Safari、iPad Chrome 與 Android Chrome 嚴格網址檢查
 * - 動態載入本站靜態腳本 bookmarklet-runner.js，未來更新腳本無須重新複製書籤
 * - 若因網路或廣告阻擋載入失敗，會跳出 alert 提示，不會靜默無反應
 */
export function buildMobileBookmarkletCode(runnerUrl = resolveBookmarkletRunnerUrl()) {
  const safeUrl = String(runnerUrl || DEFAULT_BOOKMARKLET_RUNNER_URL).replace(/'/g, '');
  const loader =
    `void(function(d){var s=d.createElement('script');` +
    `s.src='${safeUrl}?t='+Date.now();` +
    `s.onerror=function(){alert('maimai DX script load failed');};` +
    `d.body.appendChild(s);}(document))`;
  const encoded = encodeURI(loader)
    .replace(/#/g, '%23')
    .replace(/\?/g, '%3F');
  return `javascript:${encoded}`;
}
