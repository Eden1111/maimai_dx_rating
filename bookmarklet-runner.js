/**
 * maimai DX NET 手機／平板書籤小工具（Bookmarklet）獨立執行腳本
 * 由約 240 字的極短書籤載入器動態注入至已登入的 maimai DX NET 官網分頁執行。
 * 全程於使用者瀏覽器本機運作，不傳送資料至任何第三方伺服器。
 */
(async function runMaimaiDxNetBookmarklet() {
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
  titleEl.style.cssText =
    'font-weight:700;font-size:15px;margin-bottom:6px;display:flex;justify-content:space-between;align-items:center;';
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
    if (typeof pct === 'number') {
      barFill.style.width = Math.min(100, Math.max(0, pct)) + '%';
    }
  };

  panel.append(titleEl, msgEl, barWrap, btnBox);
  document.body.appendChild(panel);

  const finishCleanup = () => {
    window.__dxNetExRunning = false;
  };

  if (!host.includes('maimaidx')) {
    setStatus('請先登入 maimai DX NET 官網（maimaidx-eng.com 或 maimaidx.jp）後，再點擊此書籤！', 0);
    btnBox.append(
      mkBtn('關閉', () => {
        panel.remove();
        finishCleanup();
      })
    );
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
    imgs.some((s) => /icon_app\.png/i.test(s)) ? 'ap+' :
    imgs.some((s) => /icon_ap\.png/i.test(s)) ? 'ap' :
    imgs.some((s) => /icon_fcp\.png/i.test(s)) ? 'fc+' :
    imgs.some((s) => /icon_fc\.png/i.test(s)) ? 'fc' : '';
  const parseFs = (imgs) =>
    imgs.some((s) => /icon_(?:fdxp|fsdp)\.png/i.test(s)) ? 'fdx+' :
    imgs.some((s) => /icon_(?:fdx|fsd)\.png/i.test(s)) ? 'fdx' :
    imgs.some((s) => /icon_fsp\.png/i.test(s)) ? 'fs+' :
    imgs.some((s) => /icon_fs\.png/i.test(s)) ? 'fs' : '';
  const parseDxStars = (imgs) => {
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
    try {
      return new URL(u, location.origin).href;
    } catch {
      return '';
    }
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

  try {
    setStatus('讀取玩家資料與收藏外觀（頭像／稱號／橫幅／段位）...', 5);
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
      const hr = await fetch('/maimai-mobile/home/', { credentials: 'include' });
      if (hr.ok) {
        const hd = new DOMParser().parseFromString(await hr.text(), 'text/html');
        const hn = hd.querySelector('.name_block')?.textContent?.trim();
        const hrt = parseInt(hd.querySelector('.rating_block')?.textContent?.trim() || '0', 10);
        if (hn) playerName = hn;
        if (hrt > 0) officialRating = hrt;
        playerCollection.trophyText =
          hd.querySelector('.trophy_inner_block span')?.textContent?.trim() ||
          hd.querySelector('.trophy_inner_block')?.textContent?.trim() ||
          '';
        playerCollection.trophyRarity = parseTrophyRarity(hd);
        iconUrl =
          hd.querySelector('.basic_block img[src*="/Icon/"]')?.getAttribute('src') ||
          hd.querySelector('img[src*="/Icon/"]')?.getAttribute('src') ||
          hd.querySelector('.basic_block img.w_112')?.getAttribute('src') ||
          '';
        plateUrl = hd.querySelector('img[src*="/Plate/"]')?.getAttribute('src') || '';
        ratingBaseUrl = hd.querySelector('img[src*="rating_base"]')?.getAttribute('src') || '';
        courseRankUrl = hd.querySelector('img[src*="course_rank"]')?.getAttribute('src') || '';
        classRankUrl = hd.querySelector('img[src*="class_rank"]')?.getAttribute('src') || '';
      }
    } catch {}

    try {
      const npr = await fetch('/maimai-mobile/collection/nameplate/', { credentials: 'include' });
      if (npr.ok) {
        const npd = new DOMParser().parseFromString(await npr.text(), 'text/html');
        const eqp =
          npd.querySelector('.see_through_block img[src*="/Plate/"]')?.getAttribute('src') ||
          npd.querySelector('img[src*="/Plate/"]')?.getAttribute('src') ||
          '';
        if (eqp) plateUrl = eqp;
      }
    } catch {}

    try {
      const frr = await fetch('/maimai-mobile/collection/frame/', { credentials: 'include' });
      if (frr.ok) {
        const frd = new DOMParser().parseFromString(await frr.text(), 'text/html');
        const eqf =
          frd.querySelector('.see_through_block img[src*="/Frame/"]')?.getAttribute('src') ||
          frd.querySelector('img[src*="/Frame/"]')?.getAttribute('src') ||
          '';
        if (eqf) frameUrl = eqf;
      }
    } catch {}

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

    setStatus('讀取最近 50 首遊玩紀錄...', 12);
    const recentPlays = [];
    try {
      const rr = await fetch('/maimai-mobile/record/', { credentials: 'include' });
      if (rr.ok) {
        const rd = new DOMParser().parseFromString(await rr.text(), 'text/html');
        const seenBoxes = new Set();
        rd.querySelectorAll('.playlog_top_container').forEach((top) => {
          const box = top.closest('.p_10.t_l.f_0.v_b') || top.parentElement;
          if (!box || seenBoxes.has(box)) return;
          seenBoxes.add(box);

          const ds = (top.querySelector('img.playlog_diff')?.getAttribute('src') || '').toLowerCase();
          const contCls = (
            box.querySelector('[class*="playlog_"][class*="_container"]:not(.playlog_top_container)')?.className || ''
          ).toLowerCase();
          const diffHint = `${ds} ${contCls}`;
          const difficulty =
            /remaster|re_master/.test(diffHint) ? 'remaster' :
            diffHint.includes('master') ? 'master' :
            diffHint.includes('expert') ? 'expert' :
            diffHint.includes('advanced') ? 'advanced' :
            diffHint.includes('basic') ? 'basic' :
            diffHint.includes('utage') ? 'utage' : '';

          const subEl = top.querySelector('.sub_title');
          const subText = subEl?.textContent || top.textContent || '';
          const spans = subEl ? [...subEl.querySelectorAll('span')].map((s) => s.textContent.trim()) : [];
          const tm = subText.match(/TRACK\s*0?(\d+)/i);
          const trackNo = tm ? parseInt(tm[1], 10) : null;
          const dm = subText.match(/(\d{4}\/\d{1,2}\/\d{1,2}\s+\d{1,2}:\d{2})/);
          const playedAt = dm ? dm[1] : (spans[1] || '');

          const tn =
            box.querySelector('.basic_block.m_5.p_5.p_l_10.f_13') ||
            box.querySelector('.basic_block.f_13') ||
            box.querySelector('.basic_block') ||
            box.querySelector('.music_name_block');
          let songId = '';
          if (tn) {
            const cl = tn.cloneNode(true);
            cl.querySelectorAll('span,img,div').forEach((n) => n.remove());
            songId = cl.textContent.trim();
            if (!songId) {
              const cl2 = tn.cloneNode(true);
              cl2.querySelectorAll('.playlog_level_icon,.playlog_utage_kanji,.music_lv_block,img').forEach((n) => n.remove());
              songId = cl2.textContent.trim();
            }
          }
          const rawAcc = (box.querySelector('.playlog_achievement_txt')?.textContent || '').replace(/[\s%]/g, '');
          const achievement = parseFloat(rawAcc);
          if (!songId || !difficulty || Number.isNaN(achievement)) return;

          const ks = (
            box.querySelector('img.playlog_music_kind_icon')?.getAttribute('src') ||
            box.querySelector('img[src*="music_standard"],img[src*="music_dx"],img[src*="music_utage"]')?.getAttribute('src') ||
            ''
          ).toLowerCase();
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
            isNewRecord: Boolean(
              box.querySelector('img.playlog_achievement_newrecord,.playlog_achievement_newrecord,img[src*="newrecord"]')
            ),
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
      const res = await fetch(`/maimai-mobile/record/musicGenre/search/?genre=99&diff=${code}`, {
        credentials: 'include',
      });
      if (res.ok) {
        const doc = new DOMParser().parseFromString(await res.text(), 'text/html');
        doc.querySelectorAll('[class*="music_"][class*="_score_back"]').forEach((el) => {
          const te = el.querySelector('.music_name_block');
          const se = [...el.querySelectorAll('.music_score_block')].find((n) =>
            n.textContent.includes('%')
          );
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
          const fsStatus = parseFs(imgs);
          const dxStarFromIcon = parseDxStars(imgs);
          const dxEl = [...el.querySelectorAll('.music_score_block')].find(
            (n) => !n.textContent.includes('%')
          );
          const dxScoreRaw = dxEl ? parseInt(dxEl.textContent.replace(/[^\d]/g, ''), 10) : NaN;
          const dxScore = Number.isFinite(dxScoreRaw) && dxScoreRaw >= 0 ? dxScoreRaw : null;
          const mk = `${songId}::${type}::${key}`;
          const prev = recordMap.get(mk);
          if (!prev || achievement > prev.achievement) {
            const entryObj = { songId, type, difficulty: key, achievement, fcStatus };
            if (fsStatus) entryObj.fsStatus = fsStatus;
            if (dxScore !== null) entryObj.dxScore = dxScore;
            if (dxStarFromIcon !== null) entryObj.dxStars = dxStarFromIcon;
            recordMap.set(mk, entryObj);
          }
          const idxVal =
            el.querySelector('input[name="idx"]')?.value ||
            pa?.querySelector('input[name="idx"]')?.value ||
            '';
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
    const targets = [...idxMap.entries()].sort((a, b) => {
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
        setStatus(
          `讀取全部遊玩次數 ${i + 1}/${targets.length}（預估剩餘約 ${eta} 秒，請勿關閉分頁）...`,
          50 + Math.round(((i + 1) / targets.length) * 48)
        );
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
                const rec = recordMap.get(`${info.songId}::${info.type}::${dk}`);
                if (!rec) return;
                const m = blk.textContent.match(/(?:PLAY\s*COUNT|プレイ回数)\D*(\d+)/i);
                if (m) {
                  const pc = parseInt(m[1], 10);
                  if (Number.isFinite(pc)) rec.playCount = pc;
                }
                const blkImgs = [...blk.querySelectorAll('img')].map((im) => im.getAttribute('src') || '');
                const stIcon = parseDxStars(blkImgs);
                if (stIcon !== null) rec.dxStars = stIcon;
                const dxImg = blk.querySelector('img[src*="deluxscore"]');
                const dxScopeText = (dxImg?.parentElement?.textContent || blk.textContent || '')
                  .replace(/\b\d{4}\s*\/\s*\d{1,2}\s*\/\s*\d{1,2}\b/g, ' ');
                const ratioMatches = [...dxScopeText.matchAll(/(\d[\d,]*)\s*\/\s*(\d[\d,]*)/g)];
                for (const rm of ratioMatches) {
                  const sc = parseInt(rm[1].replace(/,/g, ''), 10);
                  const mx = parseInt(rm[2].replace(/,/g, ''), 10);
                  if (Number.isFinite(sc) && Number.isFinite(mx) && mx >= 30 && sc >= 0 && sc <= mx) {
                    rec.dxScore = sc;
                    if (stIcon === null) {
                      const st = calcDxStars(sc, mx);
                      if (st !== null) rec.dxStars = st;
                    }
                    break;
                  }
                }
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
      btnBox.append(
        mkBtn('關閉', () => {
          panel.remove();
          finishCleanup();
        })
      );
      return;
    }

    const jsonText = JSON.stringify({
      schemaVersion: '1.2.0',
      exportedAt: new Date().toISOString(),
      source: 'maimaidx-net-bookmarklet',
      player: { name: playerName, rating: officialRating, ...playerCollection },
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
          setStatus(
            '已觸發下載 maimaidx-all-scores.json！若瀏覽器未自動儲存，可改點「一鍵複製 JSON」。',
            100
          );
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
    btnBox.append(
      mkBtn('關閉', () => {
        panel.remove();
        finishCleanup();
      })
    );
    finishCleanup();
  }
})();
