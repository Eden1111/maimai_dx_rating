import {
  getSheetConstantForRegion,
  getSheetVersionForRegion,
} from '../../js/services/dxdataService.js';
import { favoritesStore } from '../../js/services/favoritesStore.js';
import { scoresStore } from '../../js/services/scoresStore.js';
import { songMetaService } from '../../js/services/songMetaService.js';
import { calculateSingleRating } from '../../js/services/ratingCalculator.js';
import {
  calculateNoteLossAnalysis,
  calculateRankRatingTable,
} from '../../js/services/sheetAnalytics.js';
import {
  createChartPillGroup,
  createSongJacketEl,
  resolveImageName,
} from '../_shared/songJacket.js';

const DIFFICULTY_LABELS = Object.freeze({
  basic: 'BASIC',
  advanced: 'ADVANCED',
  expert: 'EXPERT',
  master: 'MASTER',
  remaster: 'Re:MASTER',
});

const TYPE_LABELS = Object.freeze({
  std: '標準 (STD)',
  dx: 'DX',
  utage: '宴會場 (UTAGE)',
});

const FC_LABELS = Object.freeze({
  '': '無',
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

function fmtPct(num, digits = 4) {
  if (!Number.isFinite(num)) return '-';
  return `-${num.toFixed(digits)}%`;
}

/**
 * 譜面詳細資訊彈窗元件（使用原生 HTML5 <dialog>，維持極簡線框外觀）
 */
export class SheetDetailModal {
  constructor(parentEl) {
    this._dialog = document.createElement('dialog');
    this._dialog.className = 'wf-dialog';
    this._dialog.setAttribute('aria-label', '譜面詳細資訊');
    this._currentSheet = null;
    this._currentCtx = null;

    // 點擊遮罩外部可關閉視窗
    this._dialog.addEventListener('click', (e) => {
      if (e.target === this._dialog) {
        this.close();
      }
    });

    parentEl.appendChild(this._dialog);
  }

  open(sheet, ctx) {
    this._currentSheet = sheet;
    this._currentCtx = ctx;
    this.render();
    if (!this._dialog.open) {
      if (typeof this._dialog.showModal === 'function') {
        this._dialog.showModal();
      } else {
        this._dialog.setAttribute('open', '');
      }
    }
  }

  refreshIfOpen(ctx) {
    if (!this._dialog.open || !this._currentSheet) return;
    if (ctx) this._currentCtx = { ...this._currentCtx, ...ctx };
    this.render();
  }

  close() {
    if (this._dialog.open) {
      if (typeof this._dialog.close === 'function') {
        this._dialog.close();
      } else {
        this._dialog.removeAttribute('open');
      }
    }
  }

  destroy() {
    this.close();
    this._dialog.remove();
  }

  render() {
    const sheet = this._currentSheet;
    if (!sheet) return;
    const { region = 'intl', apBonusEnabled = true } = this._currentCtx || {};

    this._dialog.innerHTML = '';

    const container = createEl('div', 'wf-dialog-body');

    // 1. 標題列與收藏／關閉按鈕
    const header = createEl('header', 'wf-dialog-header');
    const headerMain = createEl('div', 'wf-dialog-header-main');
    const titleBlock = createEl('div', 'wf-dialog-title-wrap');

    const sheetConst = getSheetConstantForRegion(sheet, region);
    const jacketImageName = resolveImageName(this._currentCtx?.song || sheet) || resolveImageName(sheet);
    headerMain.append(
      createSongJacketEl({
        imageName: jacketImageName,
        title: sheet.songTitle,
        size: 'lg',
      })
    );

    const badges = createEl('div', 'wf-inline-controls');
    badges.append(
      createChartPillGroup({
        type: sheet.type,
        difficulty: sheet.difficulty,
        constant: sheet.isUtage ? null : sheetConst,
        level: sheet.level,
        isUtage: sheet.isUtage,
        utagePrefix: sheet.utagePrefix,
      }),
      createEl('span', 'wf-tag', `Lv.${sheet.level || '-'}`)
    );

    titleBlock.append(createEl('h2', '', sheet.songTitle), badges);
    headerMain.append(titleBlock);

    const headerActions = createEl('div', 'wf-inline-controls');

    const isFav = favoritesStore.isSheetFavorite(sheet.key);
    const favBtn = createEl(
      'button',
      `wf-button wf-button-sm wf-fav-btn${isFav ? ' is-fav' : ''}`,
      isFav ? '♥ 已收藏譜面' : '♡ 收藏譜面'
    );
    favBtn.type = 'button';
    favBtn.setAttribute('aria-pressed', String(isFav));
    favBtn.addEventListener('click', () => {
      favoritesStore.toggleSheet(sheet.key);
      this.render();
    });

    const closeBtn = createEl('button', 'wf-button wf-button-sm', '關閉 ✕');
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', () => this.close());

    headerActions.append(favBtn, closeBtn);
    header.append(headerMain, headerActions);
    container.append(header);

    // 2. 基本曲目與譜面資訊
    const infoSection = createEl('section', 'wf-section wf-panel');
    infoSection.append(createEl('h3', '', '基本譜面資訊'));

    const sheetVersion = getSheetVersionForRegion(sheet, region);
    const regionAvailability = [
      sheet.regions.jp ? '日版 (JP)' : null,
      sheet.regions.intl ? '國際版 (INTL)' : null,
    ]
      .filter(Boolean)
      .join(' / ');

    const infoGrid = createEl('dl', 'wf-detail-grid');
    const infoItems = [
      ['歌名', sheet.songTitle],
      ['曲師', sheet.artist || '-'],
      ['譜師', sheet.noteDesigner || '-'],
      ['BPM', sheet.bpm !== null ? String(sheet.bpm) : '-'],
      ['歌曲分類', sheet.category || '-'],
      ['收錄版本', sheetVersion || '-'],
      ['開放區域', regionAvailability || '-'],
      ['譜面定數', sheet.isUtage ? '宴會場不計入定數與 B50' : sheetConst.toFixed(1)],
    ];
    if (sheet.isUtage && sheet.comment) {
      infoItems.push(['宴會場說明', sheet.comment]);
    }

    infoItems.forEach(([label, value]) => {
      const pair = createEl('div', 'wf-detail-item');
      pair.append(createEl('dt', 'wf-meta', label), createEl('dd', '', value));
      infoGrid.append(pair);
    });
    infoSection.append(infoGrid);

    // 若此譜面已有個人成績，一併顯示目前記錄
    if (!sheet.isUtage) {
      const existing = scoresStore.getByKey(sheet.key);
      if (existing) {
        const calc = calculateSingleRating({
          constant: sheetConst,
          achievement: existing.achievement,
          fcStatus: existing.fcStatus,
          apBonusEnabled,
        });
        const pcNote =
          existing.playCount !== null && existing.playCount !== undefined
            ? `｜遊玩次數：${existing.playCount} 次`
            : '';
        infoSection.append(
          createEl(
            'p',
            'wf-meta wf-notice',
            `目前個人成績：${existing.achievement.toFixed(4)}%（${calc.rank}｜狀態：${FC_LABELS[existing.fcStatus] || '無'}｜Rating：${calc.rating}${calc.apBonus ? '，含 AP+1' : ''}${pcNote}）`
          )
        );
      }
    }
    container.append(infoSection);

    // 2.5 別名與譜面標籤小分區（支援顯示內建／社群／自動標籤與自訂增刪，且全部可用於關鍵字搜尋）
    const metaSection = createEl('section', 'wf-section wf-panel');
    metaSection.append(createEl('h3', '', '別名與譜面標籤'));

    const songRef = this._currentCtx?.song || {
      songId: sheet.songId,
      title: sheet.songTitle,
      apiAliases: [],
    };
    const aliasInfo = songMetaService.getSongAliasesDetailed(songRef);
    const tagInfo = songMetaService.getSheetTagsDetailed(sheet);

    // 歌曲別名區塊
    const aliasGroup = createEl('div', 'wf-meta-group');
    aliasGroup.append(createEl('h4', 'wf-subheading', '歌曲別名（俗稱／簡稱）'));
    const aliasList = createEl('div', 'wf-chip-list');

    const customAliasSet = new Set(aliasInfo.custom.map((a) => a.toLowerCase()));
    if (aliasInfo.all.length === 0) {
      aliasList.append(createEl('span', 'wf-meta', '目前尚無此曲別名，可在下方自行新增。'));
    } else {
      aliasInfo.all.forEach((alias) => {
        const isCustom = customAliasSet.has(alias.toLowerCase());
        const chip = createEl('span', 'wf-tag wf-chip-item', alias);
        if (isCustom) {
          const rmBtn = createEl('button', 'wf-chip-remove', '×');
          rmBtn.type = 'button';
          rmBtn.title = `刪除自訂別名「${alias}」`;
          rmBtn.setAttribute('aria-label', rmBtn.title);
          rmBtn.addEventListener('click', () => {
            songMetaService.removeCustomAlias(sheet.songId, alias);
            this.render();
          });
          chip.append(rmBtn);
        }
        aliasList.append(chip);
      });
    }

    const addAliasForm = document.createElement('form');
    addAliasForm.className = 'wf-inline-add-form';
    const aliasInput = document.createElement('input');
    aliasInput.type = 'text';
    aliasInput.maxLength = 40;
    aliasInput.className = 'wf-input wf-input-inline';
    aliasInput.placeholder = '輸入自訂別名（新增後可直接搜尋）...';
    const addAliasBtn = createEl('button', 'wf-button wf-button-sm', '新增別名');
    addAliasBtn.type = 'submit';
    addAliasForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = aliasInput.value.trim();
      if (!val) return;
      songMetaService.addCustomAlias(sheet.songId, val);
      this.render();
    });
    addAliasForm.append(aliasInput, addAliasBtn);
    aliasGroup.append(aliasList, addAliasForm);

    // 譜面標籤區塊
    const tagGroup = createEl('div', 'wf-meta-group');
    tagGroup.append(createEl('h4', 'wf-subheading', '譜面標籤（配置特徵／社群與自訂標籤）'));
    const tagList = createEl('div', 'wf-chip-list');

    const customTagSet = new Set(tagInfo.custom.map((t) => t.toLowerCase()));
    if (tagInfo.all.length === 0) {
      tagList.append(createEl('span', 'wf-meta', '目前尚無此譜面標籤，可在下方自行新增。'));
    } else {
      tagInfo.all.forEach((tag) => {
        const isCustom = customTagSet.has(tag.toLowerCase());
        const chip = createEl('span', 'wf-tag wf-chip-item', tag);
        if (isCustom) {
          const rmBtn = createEl('button', 'wf-chip-remove', '×');
          rmBtn.type = 'button';
          rmBtn.title = `刪除自訂標籤「${tag}」`;
          rmBtn.setAttribute('aria-label', rmBtn.title);
          rmBtn.addEventListener('click', () => {
            songMetaService.removeCustomChartTag(sheet.key, tag);
            this.render();
          });
          chip.append(rmBtn);
        }
        tagList.append(chip);
      });
    }

    const addTagForm = document.createElement('form');
    addTagForm.className = 'wf-inline-add-form';
    const tagInput = document.createElement('input');
    tagInput.type = 'text';
    tagInput.maxLength = 30;
    tagInput.className = 'wf-input wf-input-inline';
    tagInput.placeholder = '輸入自訂譜面標籤（如：體力譜、手癖、必練）...';
    const addTagBtn = createEl('button', 'wf-button wf-button-sm', '新增標籤');
    addTagBtn.type = 'submit';
    addTagForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = tagInput.value.trim();
      if (!val) return;
      songMetaService.addCustomChartTag(sheet.key, val);
      this.render();
    });
    addTagForm.append(tagInput, addTagBtn);

    tagGroup.append(tagList, addTagForm);

    const metaHint = createEl(
      'p',
      'wf-meta',
      '提示：上方顯示的所有別名與譜面標籤（包含內建、社群標籤、依物量／BPM 推導之特徵標籤與您自訂的項目）皆可直接於曲庫關鍵字搜尋欄中檢索。'
    );

    metaSection.append(aliasGroup, tagGroup, metaHint);
    container.append(metaSection);

    // 3. 按鍵數量與 GREAT / GOOD / MISS 扣分分析
    const notesSection = createEl('section', 'wf-section wf-panel');
    notesSection.append(createEl('h3', '', '按鍵物量與失分容錯分析（GREAT / GOOD / MISS）'));

    const analysis = calculateNoteLossAnalysis(sheet.noteCounts);
    if (!analysis) {
      notesSection.append(
        createEl('p', 'wf-meta', '此譜面在目前資料來源中未提供詳細按鍵數量（noteCounts）。')
      );
    } else {
      notesSection.append(
        createEl(
          'p',
          'wf-meta',
          `總物量：${analysis.totalNotes} 顆｜基礎總權重：${analysis.totalBaseUnits} 單位（1 TAP = ${analysis.baseUnitPct.toFixed(4)}%）｜每 1.0000% 容錯 ≈ ${analysis.tapGreatPer1Pct.toFixed(2)} 顆 TAP GREAT 或 ${analysis.tapMissPer1Pct.toFixed(2)} 顆 TAP MISS`
        )
      );

      // 主 Note 扣分表
      const noteTableWrap = createEl('div', 'wf-table-wrap');
      const noteTable = createEl('table', 'wf-table wf-table-compact');
      noteTable.innerHTML = `
        <thead>
          <tr>
            <th>按鍵類型</th>
            <th>數量</th>
            <th>滿分佔比</th>
            <th>GREAT 扣分</th>
            <th>GOOD 扣分</th>
            <th>MISS 扣分</th>
            <th>權重說明</th>
          </tr>
        </thead>
      `;
      const noteTbody = document.createElement('tbody');
      analysis.rows.forEach((row) => {
        const tr = document.createElement('tr');
        const hasNotes = row.count > 0;
        const greatText = !hasNotes
          ? '-'
          : row.type === 'break'
            ? `${fmtPct(row.greatLoss)} ～ ${fmtPct(row.greatLossLow)}`
            : fmtPct(row.greatLoss);

        tr.append(
          createEl('td', '', row.label),
          createEl('td', '', String(row.count)),
          createEl('td', '', hasNotes ? `${row.sharePct.toFixed(2)}%` : '0.00%'),
          createEl('td', '', greatText),
          createEl('td', '', hasNotes ? fmtPct(row.goodLoss) : '-'),
          createEl('td', '', hasNotes ? fmtPct(row.missLoss) : '-'),
          createEl('td', 'wf-meta', row.note)
        );
        noteTbody.append(tr);
      });
      noteTable.append(noteTbody);
      noteTableWrap.append(noteTable);
      notesSection.append(noteTableWrap);

      // BREAK 8 段細項扣分表
      if (analysis.breakJudgments.length > 0) {
        notesSection.append(
          createEl(
            'h4',
            'wf-subheading',
            `BREAK 細項判定扣分表（共 ${sheet.noteCounts.break} 顆，每顆 Bonus 佔 ${analysis.breakBonusPct.toFixed(4)}%）`
          )
        );
        const brkWrap = createEl('div', 'wf-table-wrap');
        const brkTable = createEl('table', 'wf-table wf-table-compact');
        brkTable.innerHTML = `
          <thead>
            <tr>
              <th>BREAK 判定區間</th>
              <th>基礎分扣分</th>
              <th>Bonus (1%) 扣分</th>
              <th>單顆總扣分</th>
            </tr>
          </thead>
        `;
        const brkBody = document.createElement('tbody');
        analysis.breakJudgments.forEach((item) => {
          const tr = document.createElement('tr');
          tr.append(
            createEl('td', '', item.label),
            createEl('td', '', fmtPct(item.baseLoss)),
            createEl('td', '', fmtPct(item.bonusLoss)),
            createEl('td', '', fmtPct(item.totalLoss))
          );
          brkBody.append(tr);
        });
        brkTable.append(brkBody);
        brkWrap.append(brkTable);
        notesSection.append(brkWrap);
      }

      // DX Score 滿分與星等門檻
      const dxLine = analysis.dxStars.map((s) => `${s.label}: ${s.score}`).join('｜');
      notesSection.append(
        createEl(
          'p',
          'wf-meta',
          `DX Score 滿分：${analysis.maxDxScore}（${dxLine}）`
        )
      );
    }
    container.append(notesSection);

    // 4. 各達成率評價（SSS+ 一路往下到 C）對應 Rating 表
    const ratingSection = createEl('section', 'wf-section wf-panel');
    ratingSection.append(createEl('h3', '', '達成率評價對應 Rating 一覽（SSS+ ～ C）'));

    if (sheet.isUtage) {
      ratingSection.append(createEl('p', 'wf-meta', '宴會場譜面無正式 Rating 計算。'));
    } else {
      const rankRows = calculateRankRatingTable(sheetConst, { apBonusEnabled: false });
      ratingSection.append(createEl('p', 'wf-meta', `依譜面定數 ${sheetConst.toFixed(1)} 計算。`));

      const rtWrap = createEl('div', 'wf-table-wrap');
      const rtTable = createEl('table', 'wf-table wf-table-compact');
      rtTable.innerHTML = `
        <thead>
          <tr>
            <th>評價等級</th>
            <th>達標達成率</th>
            <th>計算係數</th>
            <th>對應 Rating</th>
          </tr>
        </thead>
      `;
      const rtBody = document.createElement('tbody');
      rankRows.forEach((r) => {
        const tr = document.createElement('tr');
        tr.append(
          createEl('td', '', r.rank),
          createEl('td', '', `${r.achievement.toFixed(4)}%`),
          createEl('td', '', r.factor.toFixed(1)),
          createEl('td', '', String(r.rating))
        );
        rtBody.append(tr);
      });
      rtTable.append(rtBody);
      rtWrap.append(rtTable);
      ratingSection.append(rtWrap);
    }
    container.append(ratingSection);

    this._dialog.append(container);
  }
}
