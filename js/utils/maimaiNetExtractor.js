/**
 * maimai DX NET 官網成績擷取腳本集中管理模組
 * - 提供電腦版（F12 Console，含詳細註解與 Console 進度輸出）
 * - 提供手機／平板版（單行內嵌壓縮 Bookmarklet，不依賴外部 JS 檔避免 CSP 阻擋，
 *   點擊書籤立即開始完整抓取，並於官網畫面顯示浮動進度條、下載 JSON 與一鍵複製 JSON 按鈕）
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

/**
 * 手機／平板書籤小工具（Bookmarklet）本體函式
 * 注意：此函式會被序列化並壓縮為單行 `javascript:(...)()`，
 * 內部禁止使用 `//` 單行註解（一律用 `/* ... *\/` 或不寫註解）且須完全自包含（不引用外部變數）。
 */
async function mobileBookmarkletBody() {
  const existingPanel = document.getElementById('__dx_ex_panel');
  if (window.__dxNetExRunning && existingPanel) {
    existingPanel.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  window.__dxNetExRunning = true;

  const host = location.hostname;
  if (existingPanel) existingPanel.remove();

  const panel = document.createElement('div');
  panel.id = '__dx_ex_panel';
  panel.style.cssText =
    'position:fixed;top:12px;left:12px;right:12px;max-width:460px;max-height:85vh;overflow:auto;box-sizing:border-box;margin:0 auto;z-index:2147483647;' +
    'background:#fff;color:#111;border:2px solid #222;padding:14px;font:14px/1.5 system-ui,sans-serif;' +
    'box-shadow:0 6px 24px rgba(0,0,0,.35);text-align:left;';

  const titleEl = document.createElement('div');
  titleEl.style.cssText = 'font-weight:700;font-size:15px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;';
  titleEl.textContent = 'maimai DX 成績匯出小工具';

  const msgEl = document.createElement('div');
  msgEl.style.cssText = 'margin-bottom:8px;word-break:break-word;';
  msgEl.textContent = '初始化中...';

  const barWrap = document.createElement('div');
  barWrap.style.cssText = 'width:100%;height:10px;border:1px solid #333;background:#eee;margin-bottom:10px;';
  const barFill = document.createElement('div');
  barFill.style.cssText = 'width:0%;height:100%;background:#222;transition:width .2s;';
  barWrap.appendChild(barFill);

  const btnBox = document.createElement('div');
  btnBox.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px;';

  const mkBtn = (txt, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = txt;
    b.style.cssText =
      'flex:1 1 auto;min-height:42px;padding:8px 10px;border:1px solid #222;background:#f5f5f5;' +
      'color:#111;font:600 14px system-ui,sans-serif;cursor:pointer;';
    b.onclick = fn;
    return b;
  };

  const setStatus = (text, pct) => {
    msgEl.textContent = text;
    if (typeof pct === 'number') barFill.style.width = Math.min(100, Math.max(0, pct)) + '%';
  };

  panel.append(titleEl, msgEl, barWrap, btnBox);
  document.body.appendChild(panel);

  const finishCleanup = () => {
    window.__dxNetExRunning = false;
  };

  if (!host.includes('maimaidx')) {
    setStatus('請先登入 maimai DX NET 官網（maimaidx-eng.com 或 maimaidx.jp）後，再點擊此書籤！', 0);
    btnBox.append(mkBtn('關閉', () => { panel.remove(); finishCleanup(); }));
    return;
  }

  let skipDetails = false;
  const skipBtn = mkBtn('略過剩餘遊玩次數，立即輸出', () => {
    skipDetails = true;
    skipBtn.disabled = true;
    skipBtn.textContent = '正在結束並整理 JSON...';
  });
  skipBtn.style.display = 'none';
  btnBox.append(skipBtn);

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const parseFc = (imgs) =>
    imgs.some((s) => s.includes('_app') || s.includes('icon_app')) ? 'ap+' :
    imgs.some((s) => s.includes('_ap') || s.includes('icon_ap')) ? 'ap' :
    imgs.some((s) => s.includes('_fcp') || s.includes('icon_fcp')) ? 'fc+' :
    imgs.some((s) => s.includes('_fc') || s.includes('icon_fc')) ? 'fc' : '';

  try {
    setStatus('讀取玩家資料中...', 5);
    let playerName = document.querySelector('.name_block')?.textContent?.trim() || '';
    let officialRating = parseInt(document.querySelector('.rating_block')?.textContent?.trim() || '0', 10) || 0;
    try {
      const hr = await fetch('/maimai-mobile/home/', { credentials: 'include' });
      if (hr.ok) {
        const hd = new DOMParser().parseFromString(await hr.text(), 'text/html');
        const hn = hd.querySelector('.name_block')?.textContent?.trim();
        const hrt = parseInt(hd.querySelector('.rating_block')?.textContent?.trim() || '0', 10);
        if (hn) playerName = hn;
        if (hrt > 0) officialRating = hrt;
      }
    } catch {}

    setStatus('讀取最近 50 首遊玩紀錄...', 12);
    const recentPlays = [];
    try {
      const rr = await fetch('/maimai-mobile/record/', { credentials: 'include' });
      if (rr.ok) {
        const rd = new DOMParser().parseFromString(await rr.text(), 'text/html');
        rd.querySelectorAll('.p_10.t_l.f_0.v_b').forEach((box) => {
          const top = box.querySelector('.playlog_top_container');
          if (!top) return;
          const ds = top.querySelector('img.playlog_diff')?.getAttribute('src') || '';
          const difficulty =
            ds.includes('remaster') ? 'remaster' :
            ds.includes('master') ? 'master' :
            ds.includes('expert') ? 'expert' :
            ds.includes('advanced') ? 'advanced' :
            ds.includes('basic') ? 'basic' :
            ds.includes('utage') ? 'utage' : '';
          const spans = [...top.querySelectorAll('.sub_title span')].map((s) => s.textContent.trim());
          const tm = (spans[0] || '').match(/TRACK\s*0?(\d+)/i);
          const trackNo = tm ? parseInt(tm[1], 10) : null;
          const playedAt = spans[1] || '';
          const tn = box.querySelector('.basic_block .m_5.p_5.p_l_10.f_13') || box.querySelector('.basic_block .f_13');
          let songId = '';
          if (tn) {
            const cl = tn.cloneNode(true);
            cl.querySelectorAll('span,img,div').forEach((n) => n.remove());
            songId = cl.textContent.trim();
          }
          const achievement = parseFloat((box.querySelector('.playlog_achievement_txt')?.textContent || '').replace('%', ''));
          if (!songId || !difficulty || Number.isNaN(achievement)) return;
          const ks = box.querySelector('img.playlog_music_kind_icon')?.getAttribute('src') || '';
          const type =
            difficulty === 'utage' || ks.includes('utage') ? 'utage' :
            ks.includes('music_standard') ? 'std' : 'dx';
          const imgs = [...box.querySelectorAll('img')].map((im) => im.getAttribute('src') || '');
          recentPlays.push({
            songId,
            type,
            difficulty,
            achievement,
            fcStatus: parseFc(imgs),
            trackNo,
            playedAt,
            isNewRecord: Boolean(box.querySelector('img.playlog_achievement_newrecord')),
          });
        });
      }
    } catch {}

    const diffs = [
      [0, 'basic', 'BASIC'],
      [1, 'advanced', 'ADVANCED'],
      [2, 'expert', 'EXPERT'],
      [3, 'master', 'MASTER'],
      [4, 'remaster', 'Re:MASTER'],
    ];
    const recordMap = new Map();
    const idxMap = new Map();

    for (let i = 0; i < diffs.length; i++) {
      const [code, key, label] = diffs[i];
      setStatus(`讀取難度 ${i + 1}/5：${label}...`, 15 + i * 7);
      const res = await fetch(`/maimai-mobile/record/musicGenre/search/?genre=99&diff=${code}`, { credentials: 'include' });
      if (res.ok) {
        const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        doc.querySelectorAll('[class*="music_"][class*="_score_back"]').forEach((el) => {
          const te = el.querySelector('.music_name_block');
          const se = [...el.querySelectorAll('.music_score_block')].find((n) => n.textContent.includes('%'));
          if (!te || !se) return;
          const songId = te.textContent.trim();
          const achievement = parseFloat(se.textContent.replace('%', '').trim());
          if (!songId || Number.isNaN(achievement)) return;
          const pa = el.parentElement;
          const ki =
            el.querySelector('img[src*="music_standard"],img[src*="music_dx"]') ||
            pa?.querySelector(':scope>img[src*="music_standard"],:scope>img[src*="music_dx"]') ||
            el.querySelector('img.music_kind_icon') ||
            pa?.querySelector('img.music_kind_icon');
          const ks = ki?.getAttribute('src') || '';
          const type = ks.includes('music_standard') || el.closest('#sta') !== null ? 'std' : 'dx';
          const imgs = [...el.querySelectorAll('img')].map((im) => im.getAttribute('src') || '');
          const fcStatus = parseFc(imgs);
          const mk = `${songId}::${type}::${key}`;
          const prev = recordMap.get(mk);
          if (!prev || achievement > prev.achievement) {
            recordMap.set(mk, { songId, type, difficulty: key, achievement, fcStatus });
          }
          const idxVal = el.querySelector('input[name="idx"]')?.value || pa?.querySelector('input[name="idx"]')?.value || '';
          if (idxVal) {
            const sk = `${songId}::${type}`;
            const cur = idxMap.get(sk);
            if (!cur || achievement > cur.maxAcc) {
              idxMap.set(sk, { idx: idxVal, songId, type, maxAcc: achievement });
            }
          }
        });
      }
      if (i < diffs.length - 1) await sleep(260);
    }

    const recentSet = new Set(recentPlays.map((p) => `${p.songId}::${p.type}`));
    const targets = [...idxMap.entries()]
      .sort((a, b) => {
        const ar = recentSet.has(a[0]) ? 1 : 0;
        const br = recentSet.has(b[0]) ? 1 : 0;
        return br !== ar ? br - ar : b[1].maxAcc - a[1].maxAcc;
      });

    let fetchedCount = 0;
    if (targets.length > 0) {
      skipBtn.style.display = 'inline-block';
      const diffCls = [
        ['basic', 'music_basic_score_back'],
        ['advanced', 'music_advanced_score_back'],
        ['expert', 'music_expert_score_back'],
        ['master', 'music_master_score_back'],
        ['remaster', 'music_remaster_score_back'],
      ];
      const t0 = Date.now();
      for (let i = 0; i < targets.length; i++) {
        if (skipDetails) break;
        const [, info] = targets[i];
        const avg = i >= 3 ? (Date.now() - t0) / i : 320;
        const eta = Math.max(1, Math.ceil(((targets.length - i) * avg) / 1000));
        setStatus(`讀取全部遊玩次數 ${i + 1}/${targets.length}（預估剩餘約 ${eta} 秒，請勿關閉分頁）...`, 50 + Math.round(((i + 1) / targets.length) * 48));
        const du = `/maimai-mobile/record/musicDetail/?idx=${encodeURIComponent(info.idx)}`;
        try {
          let dr = await fetch(du, { credentials: 'include' });
          if (!dr.ok) {
            await sleep(800);
            dr = await fetch(du, { credentials: 'include' });
          }
          if (dr.ok) {
            const dd = new DOMParser().parseFromString(await dr.text(), 'text/html');
            diffCls.forEach(([dk, cn]) => {
              dd.querySelectorAll(`.${cn}`).forEach((blk) => {
                const m = blk.textContent.match(/(?:PLAY\s*COUNT|プレイ回数)\D*(\d+)/i);
                if (!m) return;
                const pc = parseInt(m[1], 10);
                const rec = recordMap.get(`${info.songId}::${info.type}::${dk}`);
                if (rec && Number.isFinite(pc)) rec.playCount = pc;
              });
            });
            fetchedCount++;
          }
        } catch {}
        if (i < targets.length - 1 && !skipDetails) await sleep(180);
      }
    }

    const records = [...recordMap.values()];
    btnBox.innerHTML = '';

    if (records.length === 0) {
      setStatus('未讀取到任何成績，請確認已登入 maimai DX NET 後再試一次。', 0);
      btnBox.append(mkBtn('關閉', () => { panel.remove(); finishCleanup(); }));
      return;
    }

    const jsonText = JSON.stringify({
      schemaVersion: '1.1.0',
      exportedAt: new Date().toISOString(),
      source: 'maimaidx-net-bookmarklet',
      player: { name: playerName, rating: officialRating },
      records,
      recentPlays: recentPlays.slice(0, 50),
    });

    setStatus(
      `擷取完成！玩家：${playerName || '未讀取'}｜最佳成績 ${records.length} 筆｜遊玩次數 ${fetchedCount}/${targets.length} 首｜最近紀錄 ${recentPlays.length} 筆。請下載檔案或複製文字後貼回工具站匯入。`,
      100
    );

    const fallbackBox = document.createElement('textarea');
    fallbackBox.readOnly = true;
    fallbackBox.rows = 4;
    fallbackBox.value = jsonText;
    fallbackBox.style.cssText =
      'display:none;width:100%;box-sizing:border-box;margin-top:8px;padding:6px;border:1px solid #333;font:12px/1.4 monospace;';
    panel.appendChild(fallbackBox);

    const showManualCopy = (hint) => {
      fallbackBox.style.display = 'block';
      fallbackBox.focus();
      fallbackBox.select();
      setStatus(hint, 100);
    };

    btnBox.append(
      mkBtn('下載 JSON 檔', () => {
        try {
          const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob);
          a.download = 'maimaidx-all-scores.json';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setStatus('已觸發下載 maimaidx-all-scores.json！若瀏覽器未自動儲存，可改點「一鍵複製 JSON」。', 100);
        } catch {
          showManualCopy('此瀏覽器不支援直接下載，請長按下方文字框全選複製後貼回工具站匯入。');
        }
      }),
      mkBtn('一鍵複製 JSON', async () => {
        try {
          await navigator.clipboard.writeText(jsonText);
          setStatus('已複製 JSON 至剪貼簿！現在可切回工具站的「成績匯入匯出」頁貼上匯入。', 100);
        } catch {
          try {
            fallbackBox.style.display = 'block';
            fallbackBox.focus();
            fallbackBox.select();
            const ok = document.execCommand('copy');
            setStatus(
              ok
                ? '已複製 JSON！請切回工具站「成績匯入匯出」頁貼上。'
                : '瀏覽器限制自動複製，已展開下方 JSON 文字框，請全選複製後貼回工具站。',
              100
            );
          } catch {
            showManualCopy('瀏覽器限制自動複製，請全選下方 JSON 文字後貼回工具站匯入。');
          }
        }
      }),
      mkBtn('關閉', () => {
        panel.remove();
        finishCleanup();
      })
    );
  } catch (err) {
    btnBox.innerHTML = '';
    setStatus(`擷取過程發生錯誤：${err?.message || err}`, 0);
    btnBox.append(mkBtn('關閉', () => { panel.remove(); finishCleanup(); }));
    finishCleanup();
  }
}

/**
 * 產生可直接存為 iPad/iOS Safari 與 Android Chrome 書籤網址的標準編碼單行 Bookmarklet
 * - 以 void((...)()) 包裝避免瀏覽器誤將回傳 Promise 當成導覽結果
 * - 透過 encodeURI + 轉義 # 與 ? 徹底避免手機瀏覽器 URL 解析截斷或拒絕儲存
 */
export function buildMobileBookmarkletCode() {
  const fnSource = mobileBookmarkletBody.toString();
  const compact = fnSource
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\r?\n\s*/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
  const wrapped = `void((${compact})());`;
  const encoded = encodeURI(wrapped)
    .replace(/#/g, '%23')
    .replace(/\?/g, '%3F');
  return `javascript:${encoded}`;
}
