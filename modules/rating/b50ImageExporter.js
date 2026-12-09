/**
 * B50 圖片匯出引擎（純前端 HTML5 Canvas 2D，零外部相依）
 *
 * 【階段三美術風格擴充架構】
 * - 所有配色、字型、間距與版面尺寸皆抽離至主題物件（Theme）
 * - 透過 registerB50ImageTheme(theme) 即可新增或替換美術風格
 * - 主題可選擇性提供繪圖 Hook（drawBackground / drawHeader / drawCard / drawFooter），
 *   未來階段三若要加入漸層、背景圖、曲繪縮圖、發光字體或難度色條，無需改動呼叫端程式。
 */

const DIFF_LABELS = Object.freeze({
  basic: 'BAS',
  advanced: 'ADV',
  expert: 'EXP',
  master: 'MAS',
  remaster: 'Re:M',
});

const FC_LABELS = Object.freeze({
  '': '',
  fc: 'FC',
  'fc+': 'FC+',
  ap: 'AP',
  'ap+': 'AP+',
});

/**
 * 預設主題（階段二：極簡資訊線框風格）
 * 階段三可新增華麗美術主題並設為預設，或提供下拉選單讓使用者切換多種風格。
 */
export const DEFAULT_WIREFRAME_THEME = Object.freeze({
  id: 'wireframe-basic',
  name: '極簡線框（預設）',
  description: '階段二基礎資訊版型，黑白灰中性線框，方便檢視 B50 完整數據。',
  palette: Object.freeze({
    canvasBg: '#ffffff',
    panelBg: '#f7f7f7',
    cardBg: '#ffffff',
    emptyCardBg: '#fafafa',
    border: '#bdbdbd',
    borderStrong: '#222222',
    textPrimary: '#1a1a1a',
    textSecondary: '#555555',
    badgeBg: '#efefef',
    badgeText: '#1a1a1a',
    // 預留各難度色票插槽（階段二統一維持中性灰，階段三可直接換成對應難度色）
    difficultyAccent: Object.freeze({
      basic: '#333333',
      advanced: '#333333',
      expert: '#333333',
      master: '#333333',
      remaster: '#333333',
    }),
  }),
  typography: Object.freeze({
    fontFamily: '"Noto Sans TC", "Microsoft JhengHei", system-ui, -apple-system, sans-serif',
    monoFamily: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  }),
  layout: Object.freeze({
    scale: 2, // 2x 高解析度輸出，確保文字銳利
    padding: 36,
    columns: 5,
    cardWidth: 256,
    cardHeight: 122,
    gapX: 14,
    gapY: 14,
    headerHeight: 124,
    sectionTitleHeight: 42,
    sectionGap: 28,
    footerHeight: 46,
    borderRadius: 0, // 階段三可直接調大圓角
  }),
  // 階段三可覆寫的繪圖掛鉤（未設定時使用預設線框繪製函式）
  hooks: Object.freeze({
    drawBackground: null,
    drawHeader: null,
    drawCard: null,
    drawFooter: null,
  }),
});

/** @type {Map<string, object>} */
const _themes = new Map([[DEFAULT_WIREFRAME_THEME.id, DEFAULT_WIREFRAME_THEME]]);

/**
 * 註冊新的 B50 圖片美術風格主題（供階段三擴充使用）
 * @param {object} themeDef
 */
export function registerB50ImageTheme(themeDef) {
  if (!themeDef || typeof themeDef.id !== 'string' || !themeDef.id.trim()) {
    throw new Error('registerB50ImageTheme: 主題必須包含有效的 id');
  }
  const merged = {
    ...DEFAULT_WIREFRAME_THEME,
    ...themeDef,
    palette: {
      ...DEFAULT_WIREFRAME_THEME.palette,
      ...(themeDef.palette || {}),
      difficultyAccent: {
        ...DEFAULT_WIREFRAME_THEME.palette.difficultyAccent,
        ...(themeDef.palette?.difficultyAccent || {}),
      },
    },
    typography: {
      ...DEFAULT_WIREFRAME_THEME.typography,
      ...(themeDef.typography || {}),
    },
    layout: {
      ...DEFAULT_WIREFRAME_THEME.layout,
      ...(themeDef.layout || {}),
    },
    hooks: {
      ...DEFAULT_WIREFRAME_THEME.hooks,
      ...(themeDef.hooks || {}),
    },
  };
  _themes.set(merged.id, merged);
  return merged;
}

export function getB50ImageThemes() {
  return [..._themes.values()];
}

export function getB50ImageThemeById(id) {
  return _themes.get(id) || DEFAULT_WIREFRAME_THEME;
}

function drawRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.max(0, Math.min(r || 0, Math.min(w, h) / 2));
  ctx.beginPath();
  if (radius === 0) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(ctx, text, maxWidth) {
  const str = String(text || '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  const ellipsis = '…';
  let low = 0;
  let high = str.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = str.slice(0, mid) + ellipsis;
    if (ctx.measureText(candidate).width <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return str.slice(0, Math.max(0, low)) + ellipsis;
}

function formatExportTime(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function drawDefaultBackground(ctx, width, height, theme) {
  ctx.fillStyle = theme.palette.canvasBg;
  ctx.fillRect(0, 0, width, height);
}

function drawDefaultHeader(ctx, rect, b50, options, theme) {
  const { x, y, w, h } = rect;
  const { palette, typography, layout } = theme;

  drawRoundedRectPath(ctx, x, y, w, h, layout.borderRadius);
  ctx.fillStyle = palette.panelBg;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = palette.borderStrong;
  ctx.stroke();

  const playerLabel = options.playerName ? options.playerName.trim() : 'Player';
  const b15VerText =
    Array.isArray(b50.b15Versions) && b50.b15Versions.length > 0
      ? b50.b15Versions.join(' + ')
      : b50.currentVersion || '-';

  // 左側標題與玩家名稱
  ctx.fillStyle = palette.textPrimary;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.font = `700 26px ${typography.fontFamily}`;
  const headerTitle = b50.isFiltered
    ? 'maimai DX Filtered B50'
    : 'maimai DX B50 Summary';
  ctx.fillText(headerTitle, x + 22, y + 14);

  ctx.font = `600 17px ${typography.fontFamily}`;
  ctx.fillStyle = palette.textSecondary;
  ctx.fillText(truncateText(ctx, `玩家：${playerLabel}`, w * 0.45), x + 22, y + 48);

  const metaInfo =
    b50.layoutMode === 'combined-50'
      ? `區域：${String(b50.region || 'intl').toUpperCase()}｜分組：合併取前 50 首`
      : `區域：${String(b50.region || 'intl').toUpperCase()}｜B15 版本：${b15VerText}`;

  ctx.font = `400 14px ${typography.fontFamily}`;
  ctx.fillText(truncateText(ctx, metaInfo, w * 0.60), x + 22, y + 74);

  if (b50.isFiltered && b50.filterSummary) {
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `600 13px ${typography.fontFamily}`;
    ctx.fillText(truncateText(ctx, `篩選條件：${b50.filterSummary}`, w * 0.62), x + 22, y + 98);
  }

  // 右側總 Rating 與分項摘要框
  const statBoxW = 420;
  const statBoxX = x + w - statBoxW - 20;
  const statBoxY = y + 18;
  const statBoxH = h - 36;

  drawRoundedRectPath(ctx, statBoxX, statBoxY, statBoxW, statBoxH, layout.borderRadius);
  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = palette.borderStrong;
  ctx.stroke();

  ctx.textAlign = 'left';
  ctx.fillStyle = palette.textSecondary;
  ctx.font = `600 13px ${typography.fontFamily}`;
  ctx.fillText('TOTAL RATING', statBoxX + 18, statBoxY + 14);

  ctx.fillStyle = palette.textPrimary;
  ctx.font = `700 40px ${typography.monoFamily}`;
  ctx.fillText(String(b50.totalRating), statBoxX + 18, statBoxY + 34);

  // B35 / B15 或合併模式小計
  const splitX = statBoxX + 195;
  ctx.beginPath();
  ctx.moveTo(splitX, statBoxY + 14);
  ctx.lineTo(splitX, statBoxY + statBoxH - 14);
  ctx.lineWidth = 1;
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  ctx.fillStyle = palette.textPrimary;
  ctx.font = `600 16px ${typography.fontFamily}`;
  if (b50.layoutMode === 'combined-50') {
    const cnt = (b50.combined50 || []).length;
    ctx.fillText(`入榜曲數：${cnt} / 50`, splitX + 16, statBoxY + 18);
    ctx.fillText(`符合條件：${b50.matchedRecordCount || cnt} 筆`, splitX + 16, statBoxY + 46);
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `400 12px ${typography.fontFamily}`;
    ctx.fillText(`B50 地板：${b50.combinedFloor || 0}`, splitX + 16, statBoxY + 70);
  } else {
    ctx.fillText(`B35 舊版：${b50.b35Total}`, splitX + 16, statBoxY + 18);
    ctx.fillText(`B15 現行：${b50.b15Total}`, splitX + 16, statBoxY + 46);

    ctx.fillStyle = palette.textSecondary;
    ctx.font = `400 12px ${typography.fontFamily}`;
    ctx.fillText(
      `地板：B35 ${b50.b35Floor} / B15 ${b50.b15Floor}`,
      splitX + 16,
      statBoxY + 70
    );
  }
}

function drawDefaultCard(ctx, rect, item, rankNumber, theme) {
  const { x, y, w, h } = rect;
  const { palette, typography, layout } = theme;

  drawRoundedRectPath(ctx, x, y, w, h, layout.borderRadius);

  if (!item) {
    ctx.fillStyle = palette.emptyCardBg;
    ctx.fill();
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 1;
    ctx.strokeStyle = palette.border;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = palette.textSecondary;
    ctx.font = `400 13px ${typography.monoFamily}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`#${rankNumber} (空位)`, x + w / 2, y + h / 2);
    return;
  }

  ctx.fillStyle = palette.cardBg;
  ctx.fill();
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = palette.borderStrong;
  ctx.stroke();

  // 左側難度識別細邊線（階段二為中性深灰，階段三可自動套用難度色彩）
  const accentColor =
    palette.difficultyAccent?.[item.difficulty] || palette.borderStrong;
  ctx.fillStyle = accentColor;
  ctx.fillRect(x, y, 5, h);

  const innerX = x + 13;
  const innerRight = x + w - 10;
  const innerW = innerRight - innerX;

  // 第一列：#排名 + 類型/難度（左）｜ Rating（右）
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.textSecondary;
  ctx.font = `700 12px ${typography.monoFamily}`;
  const diffTag = `${String(item.type || '').toUpperCase()} ${DIFF_LABELS[item.difficulty] || String(item.difficulty || '').toUpperCase()}`;
  ctx.fillText(`#${rankNumber}  ${diffTag}`, innerX, y + 8);

  ctx.textAlign = 'right';
  ctx.fillStyle = palette.textPrimary;
  ctx.font = `700 20px ${typography.monoFamily}`;
  ctx.fillText(String(item.rating), innerRight, y + 6);

  // 第二列：曲名
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.textPrimary;
  ctx.font = `700 15px ${typography.fontFamily}`;
  ctx.fillText(truncateText(ctx, item.title, innerW), innerX, y + 32);

  // 第三列：達成率 + 階級
  ctx.font = `700 15px ${typography.monoFamily}`;
  ctx.fillText(`${Number(item.achievement).toFixed(4)}%`, innerX, y + 56);

  ctx.textAlign = 'right';
  ctx.font = `700 14px ${typography.monoFamily}`;
  ctx.fillText(item.rank || '-', innerRight, y + 56);

  // 第四列：定數 + FC/AP 狀態（左）｜ 遊玩次數（右）
  ctx.textAlign = 'left';
  ctx.fillStyle = palette.textSecondary;
  ctx.font = `400 12px ${typography.fontFamily}`;
  const fcText = FC_LABELS[item.fcStatus] ? `｜${FC_LABELS[item.fcStatus]}` : '';
  const metaLine = `定數 ${Number(item.constant).toFixed(1)}${fcText}`;
  ctx.fillText(truncateText(ctx, metaLine, innerW * 0.58), innerX, y + 80);

  const playCountText =
    typeof item.playCount === 'number' && Number.isFinite(item.playCount)
      ? `遊玩 ${item.playCount} 次`
      : '遊玩 -';
  ctx.textAlign = 'right';
  ctx.font = `400 12px ${typography.fontFamily}`;
  ctx.fillText(truncateText(ctx, playCountText, innerW * 0.42), innerRight, y + 80);

  // 第五列：版本名稱
  ctx.textAlign = 'left';
  ctx.font = `400 11px ${typography.fontFamily}`;
  ctx.fillText(truncateText(ctx, item.version || '', innerW), innerX, y + 100);
}

function drawDefaultFooter(ctx, rect, b50, options, theme) {
  const { x, y, w } = rect;
  const { palette, typography } = theme;

  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineWidth = 1;
  ctx.strokeStyle = palette.border;
  ctx.stroke();

  ctx.textBaseline = 'top';
  ctx.fillStyle = palette.textSecondary;
  ctx.font = `400 13px ${typography.fontFamily}`;

  ctx.textAlign = 'left';
  ctx.fillText(options.siteTitle || 'maimai DX B50', x, y + 12);

  ctx.textAlign = 'right';
  ctx.fillText(`產生時間：${formatExportTime(options.exportedAt)}`, x + w, y + 12);
}

/**
 * 計算畫布總尺寸（邏輯像素，未乘 scale）
 */
export function calculateB50CanvasMetrics(
  theme = DEFAULT_WIREFRAME_THEME,
  layoutMode = 'standard'
) {
  const {
    padding,
    columns,
    cardWidth,
    cardHeight,
    gapX,
    gapY,
    headerHeight,
    sectionTitleHeight,
    sectionGap,
    footerHeight,
  } = theme.layout;

  const contentWidth = columns * cardWidth + (columns - 1) * gapX;
  const width = padding * 2 + contentWidth;

  if (layoutMode === 'combined-50') {
    const rows50 = Math.ceil(50 / columns);
    const grid50H = rows50 * cardHeight + (rows50 - 1) * gapY;
    const height =
      padding +
      headerHeight +
      sectionGap +
      sectionTitleHeight +
      grid50H +
      sectionGap +
      footerHeight +
      padding;
    return { width, height, contentWidth, grid50H };
  }

  const b35Rows = Math.ceil(35 / columns);
  const b15Rows = Math.ceil(15 / columns);
  const b35GridH = b35Rows * cardHeight + (b35Rows - 1) * gapY;
  const b15GridH = b15Rows * cardHeight + (b15Rows - 1) * gapY;

  const height =
    padding +
    headerHeight +
    sectionGap +
    sectionTitleHeight +
    b35GridH +
    sectionGap +
    sectionTitleHeight +
    b15GridH +
    sectionGap +
    footerHeight +
    padding;

  return { width, height, contentWidth, b35GridH, b15GridH };
}

/**
 * 將 computeB50() 的結果渲染至指定（或新建的）HTMLCanvasElement
 */
export function renderB50ToCanvas(b50, options = {}) {
  const theme = getB50ImageThemeById(options.themeId);
  const { layout, palette, typography, hooks } = theme;
  const layoutMode = b50?.layoutMode === 'combined-50' ? 'combined-50' : 'standard';
  const metrics = calculateB50CanvasMetrics(theme, layoutMode);

  const canvas = options.canvas || document.createElement('canvas');
  canvas.width = Math.round(metrics.width * layout.scale);
  canvas.height = Math.round(metrics.height * layout.scale);

  const ctx = canvas.getContext('2d');
  ctx.save();
  ctx.scale(layout.scale, layout.scale);

  // 1. 背景
  if (typeof hooks.drawBackground === 'function') {
    hooks.drawBackground(ctx, metrics.width, metrics.height, theme, b50, options);
  } else {
    drawDefaultBackground(ctx, metrics.width, metrics.height, theme);
  }

  let cursorY = layout.padding;

  // 2. 頁首總覽
  const headerRect = {
    x: layout.padding,
    y: cursorY,
    w: metrics.contentWidth,
    h: layout.headerHeight,
  };
  if (typeof hooks.drawHeader === 'function') {
    hooks.drawHeader(ctx, headerRect, b50, options, theme);
  } else {
    drawDefaultHeader(ctx, headerRect, b50, options, theme);
  }
  cursorY += layout.headerHeight + layout.sectionGap;

  const drawGridSection = (title, items, slotCount) => {
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `700 20px ${typography.fontFamily}`;
    ctx.fillText(title, layout.padding, cursorY + 8);
    cursorY += layout.sectionTitleHeight;

    for (let i = 0; i < slotCount; i++) {
      const col = i % layout.columns;
      const row = Math.floor(i / layout.columns);
      const cardRect = {
        x: layout.padding + col * (layout.cardWidth + layout.gapX),
        y: cursorY + row * (layout.cardHeight + layout.gapY),
        w: layout.cardWidth,
        h: layout.cardHeight,
      };
      const item = items[i] || null;
      if (typeof hooks.drawCard === 'function') {
        hooks.drawCard(ctx, cardRect, item, i + 1, theme, b50);
      } else {
        drawDefaultCard(ctx, cardRect, item, i + 1, theme);
      }
    }

    const totalRows = Math.ceil(slotCount / layout.columns);
    cursorY += totalRows * layout.cardHeight + (totalRows - 1) * layout.gapY + layout.sectionGap;
  };

  if (layoutMode === 'combined-50') {
    const items50 = b50.combined50 || [];
    drawGridSection(
      `Best 50（合併前 50 首）  總計：${b50.totalRating}（${items50.length} / 50）`,
      items50,
      50
    );
  } else {
    // 3. B35 舊版本區塊
    drawGridSection(
      `Best 35（舊版本）  小計：${b50.b35Total}（${b50.b35.length} / 35）`,
      b50.b35 || [],
      35
    );

    // 4. B15 現行版本區塊
    const b15VerLabel =
      Array.isArray(b50.b15Versions) && b50.b15Versions.length > 0
        ? b50.b15Versions.join(' + ')
        : b50.currentVersion || '-';
    drawGridSection(
      `Best 15（現行版本：${b15VerLabel}）  小計：${b50.b15Total}（${b50.b15.length} / 15）`,
      b50.b15 || [],
      15
    );
  }

  // 5. 頁尾
  const footerRect = {
    x: layout.padding,
    y: cursorY,
    w: metrics.contentWidth,
    h: layout.footerHeight,
  };
  if (typeof hooks.drawFooter === 'function') {
    hooks.drawFooter(ctx, footerRect, b50, options, theme);
  } else {
    drawDefaultFooter(ctx, footerRect, b50, options, theme);
  }

  ctx.restore();
  return canvas;
}

/**
 * 將 Canvas 轉換為 PNG 並觸發瀏覽器下載
 */
export function downloadCanvasAsPng(canvas, filename) {
  return new Promise((resolve) => {
    const safeName = filename || `b50-${Date.now()}.png`;
    if (typeof canvas.toBlob === 'function') {
      canvas.toBlob((blob) => {
        if (!blob) {
          resolve(false);
          return;
        }
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = safeName;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        resolve(true);
      }, 'image/png');
    } else {
      const a = document.createElement('a');
      a.href = canvas.toDataURL('image/png');
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      a.remove();
      resolve(true);
    }
  });
}
