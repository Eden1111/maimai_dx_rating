import { SITE_CONFIG } from '../../js/config/siteConfig.js';
import { dxdataService } from '../../js/services/dxdataService.js';
import { settingsStore } from '../../js/services/settingsStore.js';
import { scoresStore } from '../../js/services/scoresStore.js';
import { computeB50 } from '../../js/services/ratingCalculator.js';
import {
  analyzeFrequentlyPlayed,
  analyzeNearMissCharts,
  analyzePushRecommendations,
  analyzeStuckCharts,
  groupRecentPlaysIntoCredits,
} from '../../js/services/playAnalyzer.js';
import { createChartTitleButton } from '../../js/core/sheetDetailViewer.js';

const DIFF_LABELS = Object.freeze({
  basic: 'BAS',
  advanced: 'ADV',
  expert: 'EXP',
  master: 'MAS',
  remaster: 'Re:M',
  utage: '宴',
});

const FC_LABELS = Object.freeze({
  '': '-',
  fc: 'FC',
  'fc+': 'FC+',
  ap: 'AP',
  'ap+': 'AP+',
});

const TAB_OPTIONS = Object.freeze([
  { id: 'all', label: '全部總覽' },
  { id: 'recent', label: '1. 最近 50 首（投幣分組）' },
  { id: 'frequent', label: '2. 最近常玩' },
  { id: 'stuck', label: '3. 可能卡關' },
  { id: 'nearmiss', label: '4. 差一些達標' },
  { id: 'push', label: '5. B50 推分建議' },
]);

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function formatChartLabel(item) {
  const typeText = String(item.type || '').toUpperCase();
  const diffText = DIFF_LABELS[item.difficulty] || String(item.difficulty || '').toUpperCase();
  const constText =
    item.constant !== null && item.constant !== undefined
      ? `定數 ${Number(item.constant).toFixed(1)}`
      : item.level
        ? `Lv.${item.level}`
        : '';
  return `${typeText} ${diffText}${constText ? `（${constText}）` : ''}`;
}

let activeCleanup = null;

/**
 * 第二個擴充功能模組：成績分析（由原預留分頁 slot-2 正式啟用）
 * 1. 最近 50 首遊玩紀錄（依一次投幣 3～4 首分組）
 * 2. 最近常玩的譜面
 * 3. 可能卡關的譜面（< 100.5% 且比個人最佳低 >= 0.3%）
 * 4. 差一些的譜面（距離 100% 或 100.5% 差不到 0.15%）
 * 5. B50 推分建議（100.5% / 100% / 99.5% / 99% 所需最低定數與候選曲）
 */
export const slot2Module = {
  id: 'analysis',
  title: '成績分析',
  route: '/analysis',
  category: SITE_CONFIG.categories.CALCULATOR,
  description: '分析最近 50 首投幣紀錄、常玩與卡關譜面、差一點 100/100.5 譜面與 B50 推分定數建議。',
  status: 'active',
  showInNav: true,
  order: 35,

  mount(container, { eventBus }) {
    let isMounted = true;
    let dataset = dxdataService.getCachedDataset();
    let activeTab = 'all';
    let nearMissFilter = 'all'; // 'all' | '100.5' | '100.0'

    const pageEl = createEl('div', 'wf-page');

    // 1. 頁首
    const header = createEl('header', 'wf-section wf-page-header');
    const headerTop = createEl('div', 'wf-page-header-top');
    headerTop.append(
      createEl('span', 'wf-tag', SITE_CONFIG.categories.CALCULATOR),
      Object.assign(createEl('a', 'wf-link', '← 返回首頁'), { href: '#/' })
    );
    header.append(
      headerTop,
      createEl('h1', '', '個人成績分析'),
      createEl(
        'p',
        'wf-meta',
        '根據您匯入的個人成績與最近 50 首遊玩紀錄，自動整理投幣局次、常玩／卡關警示、差一點達標譜面與 B50 推分定數門檻。'
      )
    );

    // 2. 控制與子分頁切換列
    const toolbarSection = createEl('section', 'wf-section wf-panel');
    const topBar = createEl('div', 'wf-toolbar');
    const tabBar = createEl('div', 'wf-inline-controls');
    const tabButtons = new Map();

    TAB_OPTIONS.forEach((t) => {
      const btn = createEl('button', 'wf-button wf-button-sm', t.label);
      btn.type = 'button';
      btn.addEventListener('click', () => {
        activeTab = t.id;
        syncTabButtons();
        renderAllSections();
      });
      tabButtons.set(t.id, btn);
      tabBar.append(btn);
    });

    const quickTools = createEl('div', 'wf-inline-controls');
    const loadSampleBtn = createEl('button', 'wf-button wf-button-sm', '載入範例成績（含 50 首紀錄）');
    loadSampleBtn.type = 'button';
    const goImportLink = Object.assign(createEl('a', 'wf-button wf-button-sm', '前往匯入官網成績'), {
      href: '#/data-transfer',
    });
    quickTools.append(loadSampleBtn, goImportLink);

    topBar.append(tabBar, quickTools);
    const feedbackEl = createEl('p', 'wf-meta wf-feedback', '');
    toolbarSection.append(topBar, feedbackEl);

    // 3. 摘要統計卡片區
    const statsGrid = createEl('section', 'wf-grid');

    // 4. 五大分析區塊容器
    const recentSection = createEl('section', 'wf-section wf-panel');
    const frequentSection = createEl('section', 'wf-section wf-panel');
    const stuckSection = createEl('section', 'wf-section wf-panel');
    const nearMissSection = createEl('section', 'wf-section wf-panel');
    const pushSection = createEl('section', 'wf-section wf-panel');

    pageEl.append(
      header,
      toolbarSection,
      statsGrid,
      recentSection,
      frequentSection,
      stuckSection,
      nearMissSection,
      pushSection
    );
    container.appendChild(pageEl);

    function setFeedback(text) {
      feedbackEl.textContent = text;
    }

    function syncTabButtons() {
      tabButtons.forEach((btn, id) => {
        const isActive = id === activeTab;
        btn.classList.toggle('is-active-tab', isActive);
        btn.setAttribute('aria-pressed', String(isActive));
      });
    }

    function renderRecentCreditsSection(sessions, recentCount) {
      recentSection.innerHTML = '';
      recentSection.append(
        createEl('h2', '', `1. 最近 50 首遊玩紀錄（依投幣局次分隔，共 ${recentCount} 首 / ${sessions.length} 局）`),
        createEl(
          'p',
          'wf-meta',
          '依據 TRACK 編號（01～04）與遊玩時間自動區分每一局 3 首或 4 首投幣紀錄；由最新一局往下排列。'
        )
      );

      if (sessions.length === 0) {
        recentSection.append(
          createEl(
            'div',
            'wf-placeholder-box wf-dashed',
            '尚未匯入最近 50 首遊玩紀錄。請至「成績匯入匯出」複製最新版官網擷取腳本重新匯入，或點擊上方「載入範例成績」預覽效果。'
          )
        );
        return;
      }

      const sessionsWrap = createEl('div', 'wf-credit-list');

      sessions.forEach((session) => {
        const box = createEl('article', 'wf-credit-session');
        const head = createEl('div', 'wf-credit-header');
        const timeRange =
          session.startTime && session.endTime && session.startTime !== session.endTime
            ? `${session.startTime} ～ ${session.endTime}`
            : session.startTime || session.endTime || '時間未記錄';

        head.append(
          createEl(
            'strong',
            '',
            `第 ${session.sessionNumber} 局${session.sessionNumber === 1 ? '（最新）' : ''}｜本局共 ${session.trackCount} 首`
          ),
          createEl('span', 'wf-meta', timeRange)
        );

        const tableWrap = createEl('div', 'wf-table-wrap');
        const table = createEl('table', 'wf-table wf-table-compact');
        table.innerHTML = `
          <thead>
            <tr>
              <th>Track</th>
              <th>曲名／譜面</th>
              <th>本次達成率</th>
              <th>狀態</th>
              <th>與最佳比較</th>
              <th>遊玩時間</th>
            </tr>
          </thead>
        `;
        const tbody = document.createElement('tbody');

        session.tracks.forEach((t) => {
          const tr = document.createElement('tr');
          const trackLabel = t.trackNo ? `TRACK 0${t.trackNo}` : '-';

          const tdTitle = document.createElement('td');
          tdTitle.append(
            createChartTitleButton({
              title: t.title,
              key: t.key,
              songId: t.songId,
              type: t.type,
              difficulty: t.difficulty,
            }),
            createEl('div', 'wf-meta', formatChartLabel(t))
          );

          let compareText = '-';
          if (t.isNewRecord) {
            compareText = 'NEW RECORD';
          } else if (t.deltaFromBest !== null) {
            compareText =
              t.deltaFromBest >= 0
                ? '平最佳紀錄'
                : `${t.deltaFromBest.toFixed(4)}%（最佳 ${t.bestAchievement.toFixed(4)}%）`;
          }

          tr.append(
            createEl('td', '', trackLabel),
            tdTitle,
            createEl('td', '', `${t.achievement.toFixed(4)}%`),
            createEl('td', '', FC_LABELS[t.fcStatus] || '-'),
            createEl('td', '', compareText),
            createEl('td', 'wf-meta', t.playedAt || '-')
          );
          tbody.append(tr);
        });

        table.append(tbody);
        tableWrap.append(table);
        box.append(head, tableWrap);
        sessionsWrap.append(box);
      });

      recentSection.append(sessionsWrap);
    }

    function renderFrequentSection(frequentRows, recentCount) {
      frequentSection.innerHTML = '';
      frequentSection.append(
        createEl('h2', '', `2. 最近常玩的譜面（最近 ${recentCount} 首統計）`),
        createEl('p', 'wf-meta', '統計最近 50 首遊玩紀錄中重複出現次數較高的譜面，並對照生涯遊玩次數與最佳成績。')
      );

      if (frequentRows.length === 0) {
        frequentSection.append(
          createEl('div', 'wf-placeholder-box wf-dashed', '尚無最近 50 首遊玩紀錄可供統計。')
        );
        return;
      }

      const tableWrap = createEl('div', 'wf-table-wrap');
      const table = createEl('table', 'wf-table wf-table-compact');
      table.innerHTML = `
        <thead>
          <tr>
            <th>#</th>
            <th>曲名／譜面</th>
            <th>最近 50 首次數</th>
            <th>生涯遊玩次數</th>
            <th>最近平均</th>
            <th>個人最佳</th>
            <th>最後遊玩</th>
          </tr>
        </thead>
      `;
      const tbody = document.createElement('tbody');

      frequentRows.forEach((item, idx) => {
        const tr = document.createElement('tr');
        const tdTitle = document.createElement('td');
        tdTitle.append(
          createChartTitleButton({
            title: item.title,
            key: item.key,
            songId: item.songId,
            type: item.type,
            difficulty: item.difficulty,
          }),
          createEl('div', 'wf-meta', formatChartLabel(item))
        );
        tr.append(
          createEl('td', '', String(idx + 1)),
          tdTitle,
          createEl('td', '', `${item.recentCount} 次`),
          createEl(
            'td',
            '',
            item.lifetimePlayCount !== null ? `${item.lifetimePlayCount} 次` : '-'
          ),
          createEl('td', '', `${item.avgRecentAcc.toFixed(4)}%`),
          createEl('td', '', `${item.bestAchievement.toFixed(4)}%`),
          createEl('td', 'wf-meta', item.lastPlayedAt || '-')
        );
        tbody.append(tr);
      });

      table.append(tbody);
      tableWrap.append(table);
      frequentSection.append(tableWrap);
    }

    function renderStuckSection(stuckRows) {
      stuckSection.innerHTML = '';
      stuckSection.append(
        createEl('h2', '', `3. 可能卡關的譜面（共 ${stuckRows.length} 張）`),
        createEl(
          'p',
          'wf-meta',
          '判定條件：最近遊玩成績在 100.5% 以下，且相比個人最佳成績下滑達 0.3% 以上（優先列出近期重複遊玩多次的譜面）。'
        )
      );

      if (stuckRows.length === 0) {
        stuckSection.append(
          createEl(
            'div',
            'wf-placeholder-box wf-dashed',
            '目前沒有偵測到符合卡關條件的譜面（或尚未匯入最近 50 首遊玩紀錄），手感維持穩定！'
          )
        );
        return;
      }

      const tableWrap = createEl('div', 'wf-table-wrap');
      const table = createEl('table', 'wf-table wf-table-compact');
      table.innerHTML = `
        <thead>
          <tr>
            <th>曲名／譜面</th>
            <th>最近次數（下滑次數）</th>
            <th>個人最佳</th>
            <th>最近平均</th>
            <th>平均下滑</th>
            <th>最大下滑</th>
            <th>建議</th>
          </tr>
        </thead>
      `;
      const tbody = document.createElement('tbody');

      stuckRows.forEach((item) => {
        const tr = document.createElement('tr');
        const tdTitle = document.createElement('td');
        tdTitle.append(
          createChartTitleButton({
            title: item.title,
            key: item.key,
            songId: item.songId,
            type: item.type,
            difficulty: item.difficulty,
          }),
          createEl('div', 'wf-meta', formatChartLabel(item))
        );

        const advice = item.isHighFrequency
          ? '近期多次明顯低於最佳，建議先暫停連打、換曲或休息避免養成手癖。'
          : '單次發揮低於最佳超過 0.3%，可於手感較佳時再挑戰。';

        tr.append(
          tdTitle,
          createEl('td', '', `${item.recentCount} 次（下滑 ${item.slumpCount} 次）`),
          createEl('td', '', `${item.bestAchievement.toFixed(4)}%`),
          createEl('td', '', `${item.avgRecentAcc.toFixed(4)}%`),
          createEl('td', '', `-${item.avgDrop.toFixed(4)}%`),
          createEl('td', '', `-${item.maxDrop.toFixed(4)}%`),
          createEl('td', 'wf-meta', advice)
        );
        tbody.append(tr);
      });

      table.append(tbody);
      tableWrap.append(table);
      stuckSection.append(tableWrap);
    }

    function renderNearMissSection(nearData) {
      nearMissSection.innerHTML = '';
      nearMissSection.append(
        createEl('h2', '', `4. 差一些的譜面（共 ${nearData.all.length} 張）`),
        createEl(
          'p',
          'wf-meta',
          '從個人全部最佳成績中，列出距離 100.5000%（SSS+）或 100.0000%（SSS）差距在 0.15% 以內的譜面，並試算達標後對 B50 總分的實際加分。'
        )
      );

      const filterBar = createEl('div', 'wf-inline-controls');
      const filterChoices = [
        { id: 'all', label: `全部（${nearData.all.length}）` },
        { id: '100.5', label: `差一點 100.5% SSS+（${nearData.near1005.length}）` },
        { id: '100.0', label: `差一點 100.0% SSS（${nearData.near1000.length}）` },
      ];
      filterChoices.forEach((choice) => {
        const btn = createEl(
          'button',
          `wf-button wf-button-sm${nearMissFilter === choice.id ? ' is-active-tab' : ''}`,
          choice.label
        );
        btn.type = 'button';
        btn.addEventListener('click', () => {
          nearMissFilter = choice.id;
          renderAllSections();
        });
        filterBar.append(btn);
      });
      nearMissSection.append(filterBar);

      const rows =
        nearMissFilter === '100.5'
          ? nearData.near1005
          : nearMissFilter === '100.0'
            ? nearData.near1000
            : nearData.all;

      if (rows.length === 0) {
        nearMissSection.append(
          createEl('div', 'wf-placeholder-box wf-dashed', '目前沒有符合條件的「差一些」譜面。')
        );
        return;
      }

      const tableWrap = createEl('div', 'wf-table-wrap');
      const table = createEl('table', 'wf-table wf-table-compact');
      table.innerHTML = `
        <thead>
          <tr>
            <th>曲名／譜面</th>
            <th>分類</th>
            <th>目前最佳</th>
            <th>目標門檻</th>
            <th>差距</th>
            <th>單曲加分</th>
            <th>預估 B50 加分</th>
            <th>遊玩次數</th>
          </tr>
        </thead>
      `;
      const tbody = document.createElement('tbody');

      rows.forEach((item) => {
        const tr = document.createElement('tr');
        const tdTitle = document.createElement('td');
        tdTitle.append(
          createChartTitleButton({
            title: item.title,
            key: item.key,
            songId: item.songId,
            type: item.type,
            difficulty: item.difficulty,
          }),
          createEl('div', 'wf-meta', formatChartLabel(item))
        );
        tr.append(
          tdTitle,
          createEl('td', '', item.bucket),
          createEl('td', '', `${item.achievement.toFixed(4)}%`),
          createEl('td', '', `${item.targetAchievement.toFixed(1)}% (${item.targetRank})`),
          createEl('td', '', `差 ${item.gap.toFixed(4)}%`),
          createEl('td', '', item.singleGain > 0 ? `+${item.singleGain}` : '0'),
          createEl('td', '', item.b50Gain > 0 ? `+${item.b50Gain}` : '0（未達地板）'),
          createEl('td', '', item.playCount !== null ? `${item.playCount} 次` : '-')
        );
        tbody.append(tr);
      });

      table.append(tbody);
      tableWrap.append(table);
      nearMissSection.append(tableWrap);
    }

    function renderPushSection(pushData, b50) {
      pushSection.innerHTML = '';
      const b15VerText = b50.b15Versions?.length ? b50.b15Versions.join(' + ') : '-';
      pushSection.append(
        createEl('h2', '', '5. B50 推分建議（各達成率所需最低定數）'),
        createEl(
          'p',
          'wf-meta',
          `依據目前 B35 地板（${b50.b35Floor}）與 B15 地板（${b50.b15Floor}｜計入版本：${b15VerText}），計算推到 100.5% / 100% / 99.5% / 99% 時，分別至少需要多高的譜面定數才能為總 Rating 加分。`
        )
      );

      const twoCol = createEl('div', 'wf-two-col');

      const buildBucketCard = (plan) => {
        const card = createEl('div', 'wf-card');
        card.append(
          createEl('h3', '', `${plan.bucket}（目前 ${plan.currentCount} / ${plan.maxCount}｜地板 ${plan.floorRating}）`),
          createEl(
            'p',
            'wf-meta',
            plan.isFull
              ? `新成績單曲 Rating 需達到 ${plan.floorRating + 1} 以上才能置換地板加分。`
              : `此分組尚未填滿 ${plan.maxCount} 首，任意非零成績皆可直接加分！`
          )
        );

        const tableWrap = createEl('div', 'wf-table-wrap');
        const table = createEl('table', 'wf-table wf-table-compact');
        table.innerHTML = `
          <thead>
            <tr>
              <th>目標達成率</th>
              <th>所需最低定數</th>
              <th>可得 Rating</th>
              <th>超過地板</th>
            </tr>
          </thead>
        `;
        const tbody = document.createElement('tbody');

        plan.tiers.forEach((tier) => {
          const tr = document.createElement('tr');
          tr.append(
            createEl('td', '', `${tier.targetAchievement.toFixed(1)}% (${tier.targetRank})`),
            createEl('td', '', tier.feasible ? `定數 ≥ ${tier.minConstant.toFixed(1)}` : '超出 15.0 上限'),
            createEl('td', '', tier.feasible ? String(tier.ratingAtMin) : '-'),
            createEl('td', '', tier.feasible ? `+${tier.gainOverFloor}` : '-')
          );
          tbody.append(tr);
        });

        table.append(tbody);
        tableWrap.append(table);
        card.append(tableWrap);

        // 列出 100.5% 與 100.0% 的具體曲庫候選參考（每首歌名皆可點擊查看詳情）
        const sampleBlock = createEl('div', 'wf-section');
        plan.tiers.slice(0, 2).forEach((tier) => {
          if (!tier.feasible || tier.recommendedCharts.length === 0) return;
          const recRow = createEl('div', 'wf-rec-chip-list');
          recRow.append(
            createEl(
              'span',
              'wf-meta',
              `推薦挑戰 ${tier.targetAchievement.toFixed(1)}%（定數 ${tier.minConstant.toFixed(1)}+）：`
            )
          );
          tier.recommendedCharts.forEach((c) => {
            const chip = createEl('span', 'wf-rec-chip');
            chip.append(
              createChartTitleButton({
                title: c.title,
                key: c.key,
                songId: c.title,
                type: c.type,
                difficulty: c.difficulty,
              }),
              createEl(
                'span',
                'wf-meta',
                `[${c.type.toUpperCase()} ${DIFF_LABELS[c.difficulty] || c.difficulty} ${c.constant.toFixed(1)}${c.currentAcc !== null ? `，目前 ${c.currentAcc.toFixed(2)}%` : ''}]`
              )
            );
            recRow.append(chip);
          });
          sampleBlock.append(recRow);
        });
        card.append(sampleBlock);
        return card;
      };

      twoCol.append(buildBucketCard(pushData.b35), buildBucketCard(pushData.b15));
      pushSection.append(twoCol);
    }

    function renderAllSections() {
      const settings = settingsStore.getAll();
      const records = scoresStore.getAll();
      const recentPlays = scoresStore.getRecentPlays();
      const recordsByKey = new Map(records.map((r) => [r.key, r]));

      const b50 = computeB50({
        records,
        dataset,
        region: settings.region,
        currentVersionOverride: settings.currentVersionOverride,
        b15VersionScope: settings.b15VersionScope,
        apBonusEnabled: settings.apBonusEnabled,
      });

      const sessions = groupRecentPlaysIntoCredits(recentPlays, {
        recordsByKey,
        dataset,
        region: settings.region,
      });
      const frequentRows = analyzeFrequentlyPlayed(recentPlays, {
        recordsByKey,
        dataset,
        region: settings.region,
      });
      const stuckRows = analyzeStuckCharts(recentPlays, {
        recordsByKey,
        dataset,
        region: settings.region,
      });
      const nearData = analyzeNearMissCharts({
        records,
        dataset,
        region: settings.region,
        b50,
        apBonusEnabled: settings.apBonusEnabled,
      });
      const pushData = analyzePushRecommendations({
        b50,
        recordsByKey,
        dataset,
        region: settings.region,
      });

      // 摘要卡片
      statsGrid.innerHTML = '';
      const summaryCards = [
        {
          label: '目前總 Rating（B50）',
          value: String(b50.totalRating),
          sub: `B35 地板 ${b50.b35Floor}｜B15 地板 ${b50.b15Floor}`,
        },
        {
          label: '最近 50 首紀錄',
          value: `${recentPlays.length} 首`,
          sub: `自動分隔為 ${sessions.length} 局（3～4 首／局）`,
        },
        {
          label: '可能卡關譜面',
          value: `${stuckRows.length} 張`,
          sub: '100.5% 以下且較最佳下滑 ≥ 0.3%',
        },
        {
          label: '差一些達標譜面',
          value: `${nearData.all.length} 張`,
          sub: `差 100.5%：${nearData.near1005.length}｜差 100%：${nearData.near1000.length}`,
        },
      ];
      summaryCards.forEach((c) => {
        const card = createEl('article', 'wf-card');
        card.append(
          createEl('span', 'wf-meta', c.label),
          createEl('strong', 'wf-big-stat', c.value),
          createEl('span', 'wf-meta', c.sub)
        );
        statsGrid.append(card);
      });

      renderRecentCreditsSection(sessions, recentPlays.length);
      renderFrequentSection(frequentRows, recentPlays.length);
      renderStuckSection(stuckRows);
      renderNearMissSection(nearData);
      renderPushSection(pushData, b50);

      // 依目前選取頁籤控制顯示
      recentSection.hidden = activeTab !== 'all' && activeTab !== 'recent';
      frequentSection.hidden = activeTab !== 'all' && activeTab !== 'frequent';
      stuckSection.hidden = activeTab !== 'all' && activeTab !== 'stuck';
      nearMissSection.hidden = activeTab !== 'all' && activeTab !== 'nearmiss';
      pushSection.hidden = activeTab !== 'all' && activeTab !== 'push';
    }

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
            `已載入 ${res.totalCount} 筆範例成績與 ${res.recentCount} 首模擬最近遊玩紀錄，可立即檢視 5 項分析！`
          );
        }
      } finally {
        if (isMounted) loadSampleBtn.disabled = false;
      }
    });

    async function ensureLoaded() {
      if (!dataset) {
        setFeedback('正在載入曲庫以對應譜面定數與版本...');
        try {
          dataset = await dxdataService.load();
        } catch (err) {
          if (isMounted) setFeedback(`曲庫載入失敗：${err.message}`);
          return;
        }
      }
      if (!isMounted) return;
      setFeedback('');
      syncTabButtons();
      renderAllSections();
    }

    const unsubs = [
      eventBus.on('scores:updated', () => {
        if (isMounted) renderAllSections();
      }),
      eventBus.on('settings:changed', () => {
        if (isMounted) renderAllSections();
      }),
      eventBus.on('dxdata:loaded', () => {
        if (!isMounted) return;
        dataset = dxdataService.getCachedDataset();
        renderAllSections();
      }),
    ];

    activeCleanup = () => {
      isMounted = false;
      unsubs.forEach((off) => off());
    };

    syncTabButtons();
    ensureLoaded();
  },

  unmount() {
    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }
  },
};
