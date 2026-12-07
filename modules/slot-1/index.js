import { SITE_CONFIG } from '../../js/config/siteConfig.js';
import {
  buildGoogleMapsUrl,
  filterArcades,
  formatDistanceKm,
  getCitiesSummary,
  getDistrictsSummary,
  loadArcadesData,
} from '../../js/services/arcadeService.js';
import { loadLeaflet } from './leafletLoader.js';

const EXTERNAL_MAP_URL = 'https://maimaidx.tw/map/';
const TAIWAN_CENTER = [23.75, 120.95];
const TAIWAN_ZOOM = 7;

function createEl(tag, className, text) {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

let activeCleanup = null;

/**
 * 第一個擴充功能模組：台灣 maimai DX 機台地圖
 * - 移除會受 X-Frame-Options 阻擋的 iframe
 * - 改採 Leaflet.js + OpenStreetMap + 本地 data/arcades.json
 * - 支援縣市／行政區聯動篩選、店名與地址搜尋、定位附近機台排序、與下方完整文字店鋪清單
 */
export const slot1Module = {
  id: 'arcade-map',
  title: '機台地圖',
  route: '/arcade-map',
  category: SITE_CONFIG.categories.LOOKUP,
  description: '台灣 maimai DX 互動機台地圖（Leaflet + OpenStreetMap），支援縣市／行政區篩選、地址店名搜尋與附近機台定位。',
  status: 'active',
  showInNav: true,
  order: 40,

  mount(container) {
    let isMounted = true;
    let payload = null;
    let leafletLib = null;
    let mapInstance = null;
    let markerLayer = null;
    let userMarker = null;
    /** @type {Map<string, any>} */
    const markerById = new Map();

    const state = {
      city: '',
      district: '',
      keyword: '',
      userLocation: null, // { lat, lng }
    };

    const pageEl = createEl('div', 'wf-page');

    // 1. 頁首區與資料來源標註
    const header = createEl('header', 'wf-section wf-page-header');
    const headerTop = createEl('div', 'wf-page-header-top');
    headerTop.append(
      createEl('span', 'wf-tag', SITE_CONFIG.categories.LOOKUP),
      Object.assign(createEl('a', 'wf-link', '← 返回首頁'), { href: '#/' })
    );
    header.append(
      headerTop,
      createEl('h1', '', '台灣 maimai DX 機台地圖'),
      createEl(
        'p',
        'wf-meta',
        '使用 Leaflet.js + OpenStreetMap 搭配本地資料檔（data/arcades.json）呈現；資料來源整理自 maimaidx.tw/map/ 與 SEGA ALL.Net 公開設置店鋪資料。'
      )
    );

    // 2. Leaflet 互動地圖區塊（位於篩選選項上方，地圖右上角內建「◎ 定位目前位置」按鈕）
    const mapSection = createEl('section', 'wf-section wf-panel wf-map-panel');
    const mapTopBar = createEl('div', 'wf-toolbar');
    const mapStatus = createEl('p', 'wf-meta', '正在載入 OpenStreetMap 互動地圖...');
    const mapControls = createEl('div', 'wf-inline-controls');

    const clearLocateBtn = createEl('button', 'wf-button wf-button-sm', '清除定位');
    clearLocateBtn.type = 'button';
    clearLocateBtn.hidden = true;

    mapControls.append(clearLocateBtn);
    mapTopBar.append(mapStatus, mapControls);

    const mapFeedbackMsg = createEl('p', 'wf-meta wf-feedback', '');
    const mapBox = createEl('div', 'wf-leaflet-map');
    mapBox.setAttribute('aria-label', '台灣 maimai DX 互動機台地圖');
    mapSection.append(mapTopBar, mapFeedbackMsg, mapBox);
    let mapLocateCtrlBtn = null;

    // 3. 篩選條件區（縣市、行政區、店名／地址搜尋；不含定位按鈕）
    const filterSection = createEl('section', 'wf-section wf-panel');
    const filterGrid = createEl('div', 'wf-filter-grid');

    // 縣市下拉選單
    const cityField = createEl('label', 'wf-field');
    cityField.append(createEl('span', 'wf-field-label', '縣市分類'));
    const citySelect = document.createElement('select');
    citySelect.className = 'wf-input';
    cityField.append(citySelect);

    // 行政區聯動下拉選單
    const districtField = createEl('label', 'wf-field');
    districtField.append(createEl('span', 'wf-field-label', '行政區分類'));
    const districtSelect = document.createElement('select');
    districtSelect.className = 'wf-input';
    districtField.append(districtSelect);

    // 店名／地址關鍵字搜尋
    const kwField = createEl('label', 'wf-field');
    kwField.append(createEl('span', 'wf-field-label', '搜尋店名或地址'));
    const kwInput = document.createElement('input');
    kwInput.type = 'search';
    kwInput.className = 'wf-input';
    kwInput.placeholder = '輸入中文／英文店名、官方名稱或地址關鍵字...';
    kwField.append(kwInput);

    filterGrid.append(cityField, districtField, kwField);

    // 工具列按鈕（重設篩選、前往 maimaidx.tw/map/）
    const actionRow = createEl('div', 'wf-toolbar');
    const leftActions = createEl('div', 'wf-inline-controls');

    const resetBtn = createEl('button', 'wf-button', '重設篩選');
    resetBtn.type = 'button';
    leftActions.append(resetBtn);

    const externalLink = createEl('a', 'wf-button', '前往 maimaidx.tw/map/ ↗');
    externalLink.href = EXTERNAL_MAP_URL;
    externalLink.target = '_blank';
    externalLink.rel = 'noopener noreferrer';

    actionRow.append(leftActions, externalLink);

    const feedbackMsg = createEl('p', 'wf-meta wf-feedback', '');
    filterSection.append(filterGrid, actionRow, feedbackMsg);

    // 4. 下方文字店鋪資訊清單（含總數、維護時間提醒、資料來源標註）
    const listSection = createEl('section', 'wf-section wf-panel');

    const listHeader = createEl('div', 'wf-section');
    const totalSummaryEl = createEl('p', 'wf-arcade-total', '正在載入設置店鋪資料...');
    const maintNoticeEl = createEl(
      'p',
      'wf-meta wf-notice',
      '⚠ 伺服器維護時間：每週三 00:00～03:00，其他日 00:00～01:00，維護期間將無法連線進行遊戲。夜場玩家務必特別注意！'
    );
    const sourceAttributionEl = createEl('p', 'wf-meta', '');
    listHeader.append(totalSummaryEl, maintNoticeEl, sourceAttributionEl);

    const arcadeListEl = createEl('div', 'wf-arcade-list');
    listSection.append(listHeader, arcadeListEl);

    pageEl.append(header, mapSection, filterSection, listSection);
    container.appendChild(pageEl);

    function setFeedback(text) {
      feedbackMsg.textContent = text;
    }

    function setMapFeedback(text) {
      mapFeedbackMsg.textContent = text;
    }

    function syncCityOptions() {
      if (!payload) return;
      const cities = getCitiesSummary(payload.arcades);
      citySelect.innerHTML = '';

      const allOpt = document.createElement('option');
      allOpt.value = '';
      allOpt.textContent = `全部縣市（共 ${payload.arcades.length} 間）`;
      citySelect.append(allOpt);

      cities.forEach(({ city, count }) => {
        const opt = document.createElement('option');
        opt.value = city;
        opt.textContent = `${city}（${count}）`;
        citySelect.append(opt);
      });
      citySelect.value = state.city;
    }

    function syncDistrictOptions() {
      if (!payload) return;
      const districts = getDistrictsSummary(payload.arcades, state.city);
      districtSelect.innerHTML = '';

      const allOpt = document.createElement('option');
      allOpt.value = '';
      allOpt.textContent = state.city ? `全部行政區（${state.city}）` : '全部行政區（請先選縣市或直接篩選）';
      districtSelect.append(allOpt);

      districts.forEach(({ district, count }) => {
        const opt = document.createElement('option');
        opt.value = district;
        opt.textContent = `${district}（${count}）`;
        districtSelect.append(opt);
      });

      if ([...districtSelect.options].some((o) => o.value === state.district)) {
        districtSelect.value = state.district;
      } else {
        state.district = '';
        districtSelect.value = '';
      }
    }

    function renderMapMarkers(filteredArcades) {
      if (!mapInstance || !leafletLib || !markerLayer) return;

      markerLayer.clearLayers();
      markerById.clear();

      const boundsPoints = [];

      filteredArcades.forEach((arcade) => {
        if (!Number.isFinite(arcade.lat) || !Number.isFinite(arcade.lng)) return;

        const distHtml =
          arcade.distanceKm !== null
            ? `<div><strong>距離：</strong>約 ${escapeHtml(formatDistanceKm(arcade.distanceKm))}</div>`
            : '';

        const popupHtml = `
          <div class="wf-map-popup">
            <strong>[${escapeHtml(arcade.cityShort || arcade.city)}] ${escapeHtml(arcade.nameZh)}</strong>
            ${arcade.nameEn ? `<div>${escapeHtml(arcade.nameEn)}</div>` : ''}
            ${arcade.officialName ? `<div>官方名：${escapeHtml(arcade.officialName)}</div>` : ''}
            <div>地址：${escapeHtml(arcade.address)}</div>
            ${distHtml}
            <div style="margin-top:6px;">
              <a href="${buildGoogleMapsUrl(arcade)}" target="_blank" rel="noopener noreferrer">開啟 Google Maps 導航 ↗</a>
            </div>
          </div>
        `;

        const marker = leafletLib.marker([arcade.lat, arcade.lng]).bindPopup(popupHtml);
        markerLayer.addLayer(marker);
        markerById.set(arcade.id, marker);
        boundsPoints.push([arcade.lat, arcade.lng]);
      });

      // 使用者定位點
      if (userMarker) {
        mapInstance.removeLayer(userMarker);
        userMarker = null;
      }
      if (state.userLocation) {
        userMarker = leafletLib
          .circleMarker([state.userLocation.lat, state.userLocation.lng], {
            radius: 8,
            weight: 2,
            color: '#1a1a1a',
            fillColor: '#ffffff',
            fillOpacity: 1,
          })
          .bindPopup('<strong>您目前的位置</strong>')
          .addTo(mapInstance);
      }

      if (boundsPoints.length === 1) {
        mapInstance.setView(boundsPoints[0], 15);
      } else if (boundsPoints.length > 1) {
        const isUnfiltered = !state.city && !state.district && !state.keyword && !state.userLocation;
        if (isUnfiltered) {
          mapInstance.setView(TAIWAN_CENTER, TAIWAN_ZOOM);
        } else if (state.userLocation && !state.city && !state.district && !state.keyword) {
          // 剛定位時聚焦使用者與最近的 5 間機台
          const nearestPts = boundsPoints.slice(0, 5);
          nearestPts.push([state.userLocation.lat, state.userLocation.lng]);
          mapInstance.fitBounds(nearestPts, { padding: [30, 30], maxZoom: 15 });
        } else {
          mapInstance.fitBounds(boundsPoints, { padding: [30, 30], maxZoom: 15 });
        }
      } else {
        mapInstance.setView(TAIWAN_CENTER, TAIWAN_ZOOM);
      }
    }

    function renderArcadeList(filteredArcades) {
      if (!payload) return;

      const totalCount = payload.arcades.length;
      const shownCount = filteredArcades.length;
      totalSummaryEl.textContent =
        shownCount === totalCount
          ? `目前全台共收錄 ${totalCount} 間 maimai DX 設置店鋪${state.userLocation ? '（已依距離由近到遠排序）' : ''}`
          : `目前符合條件：${shownCount} / ${totalCount} 間 maimai DX 設置店鋪${state.userLocation ? '（已依距離由近到遠排序）' : ''}`;

      arcadeListEl.innerHTML = '';

      if (filteredArcades.length === 0) {
        arcadeListEl.append(
          createEl('div', 'wf-placeholder-box wf-dashed', '找不到符合條件的店鋪，請嘗試調整縣市、行政區或搜尋關鍵字。')
        );
        return;
      }

      const frag = document.createDocumentFragment();

      filteredArcades.forEach((arcade) => {
        const item = createEl('article', 'wf-arcade-item');

        const topRow = createEl('div', 'wf-arcade-item-top');
        const nameTitle = createEl(
          'h3',
          'wf-arcade-title',
          `[${arcade.cityShort || arcade.city}] ${arcade.nameZh}`
        );
        const badges = createEl('div', 'wf-inline-controls');
        badges.append(createEl('span', 'wf-tag', `${arcade.city} ${arcade.district}`));
        if (arcade.distanceKm !== null) {
          badges.append(createEl('span', 'wf-tag', `距離約 ${formatDistanceKm(arcade.distanceKm)}`));
        }
        topRow.append(nameTitle, badges);

        const detailsWrap = createEl('div', 'wf-arcade-details');
        if (arcade.nameEn) {
          detailsWrap.append(createEl('p', 'wf-arcade-en', arcade.nameEn));
        }
        if (arcade.officialName) {
          detailsWrap.append(createEl('p', 'wf-meta', `官方登錄名稱：${arcade.officialName}`));
        }
        detailsWrap.append(createEl('p', 'wf-arcade-address', `地址：${arcade.address}`));

        const itemActions = createEl('div', 'wf-actions');

        const focusMapBtn = createEl('button', 'wf-button wf-button-sm', '在地圖上定位查看');
        focusMapBtn.type = 'button';
        focusMapBtn.disabled = !mapInstance;
        focusMapBtn.addEventListener('click', () => {
          if (!mapInstance) return;
          const marker = markerById.get(arcade.id);
          mapBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
          mapInstance.setView([arcade.lat, arcade.lng], 16, { animate: true });
          if (marker) {
            marker.openPopup();
          }
        });

        const gmapLink = createEl('a', 'wf-button wf-button-sm', 'Google Maps 導航 ↗');
        gmapLink.href = buildGoogleMapsUrl(arcade);
        gmapLink.target = '_blank';
        gmapLink.rel = 'noopener noreferrer';

        itemActions.append(focusMapBtn, gmapLink);
        item.append(topRow, detailsWrap, itemActions);
        frag.append(item);
      });

      arcadeListEl.append(frag);
    }

    function applyFilterAndRender() {
      if (!payload) return;
      const filtered = filterArcades(payload.arcades, state);
      renderMapMarkers(filtered);
      renderArcadeList(filtered);
    }

    async function initMap() {
      try {
        const L = await loadLeaflet();
        if (!isMounted) return;
        leafletLib = L;

        mapInstance = L.map(mapBox, {
          center: TAIWAN_CENTER,
          zoom: TAIWAN_ZOOM,
          scrollWheelZoom: true,
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          maxZoom: 19,
          attribution: '&copy; OpenStreetMap contributors',
        }).addTo(mapInstance);

        markerLayer = L.layerGroup().addTo(mapInstance);

        // 在互動地圖右上角加入原生「定位目前位置」控制鈕
        const LocateControl = L.Control.extend({
          options: { position: 'topright' },
          onAdd() {
            const btn = L.DomUtil.create('button', 'wf-map-locate-ctrl');
            btn.type = 'button';
            btn.title = '定位到目前所在位置';
            btn.setAttribute('aria-label', '定位到目前所在位置');
            btn.textContent = '◎ 定位目前位置';
            L.DomEvent.disableClickPropagation(btn);
            L.DomEvent.on(btn, 'click', () => triggerLocateUser());
            mapLocateCtrlBtn = btn;
            return btn;
          },
        });
        new LocateControl().addTo(mapInstance);

        mapStatus.textContent = '互動地圖已就緒（OpenStreetMap｜點擊標記或下方店鋪可查看詳情）';

        if (payload) {
          applyFilterAndRender();
        }
      } catch (error) {
        if (!isMounted) return;
        mapStatus.textContent = `互動地圖暫時無法載入（${error.message}），可能處於離線狀態；下方文字店鋪清單與篩選功能仍可完整離線使用。`;
        mapBox.classList.add('wf-dashed');
        mapBox.textContent = '無法載入 Leaflet / OpenStreetMap 圖磚，請檢查網路連線或點擊上方「前往 maimaidx.tw/map/ ↗」。';
      }
    }

    async function initData() {
      try {
        const loaded = await loadArcadesData();
        if (!isMounted) return;
        payload = loaded;

        if (payload.maintenanceNotice) {
          maintNoticeEl.textContent = `⚠ ${payload.maintenanceNotice}`;
        }

        // 明確標註資料來源
        sourceAttributionEl.innerHTML = '';
        const srcText = document.createTextNode(
          `資料來源：${payload.source?.name || 'maimaidx.tw/map/'}（`
        );
        const srcLink = createEl('a', '', payload.source?.url || EXTERNAL_MAP_URL);
        srcLink.href = payload.source?.url || EXTERNAL_MAP_URL;
        srcLink.target = '_blank';
        srcLink.rel = 'noopener noreferrer';
        const srcTail = document.createTextNode(
          `），更新日期：${payload.updatedAt || '-'}。${payload.source?.note || ''}`
        );
        sourceAttributionEl.append(srcText, srcLink, srcTail);

        syncCityOptions();
        syncDistrictOptions();
        applyFilterAndRender();
      } catch (error) {
        if (!isMounted) return;
        totalSummaryEl.textContent = `載入本地機台資料失敗：${error.message}`;
      }
    }

    // 篩選與定位事件繫結
    citySelect.addEventListener('change', () => {
      state.city = citySelect.value;
      state.district = '';
      syncDistrictOptions();
      applyFilterAndRender();
    });

    districtSelect.addEventListener('change', () => {
      state.district = districtSelect.value;
      applyFilterAndRender();
    });

    kwInput.addEventListener('input', () => {
      state.keyword = kwInput.value;
      applyFilterAndRender();
    });

    function triggerLocateUser() {
      if (!navigator.geolocation) {
        setMapFeedback('您的瀏覽器不支援地理定位功能。');
        return;
      }
      if (mapLocateCtrlBtn) {
        mapLocateCtrlBtn.disabled = true;
        mapLocateCtrlBtn.textContent = '定位中...';
      }
      setMapFeedback('正在取得您目前所在位置...');
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!isMounted) return;
          if (mapLocateCtrlBtn) {
            mapLocateCtrlBtn.disabled = false;
            mapLocateCtrlBtn.textContent = '◎ 定位目前位置';
          }
          state.userLocation = {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
          };
          clearLocateBtn.hidden = false;
          setMapFeedback('已定位至您目前所在位置，下方清單已同步依距離由近到遠排序。');
          applyFilterAndRender();
          if (mapInstance) {
            mapInstance.setView([state.userLocation.lat, state.userLocation.lng], 14, {
              animate: true,
            });
            if (userMarker) userMarker.openPopup();
          }
        },
        (err) => {
          if (!isMounted) return;
          if (mapLocateCtrlBtn) {
            mapLocateCtrlBtn.disabled = false;
            mapLocateCtrlBtn.textContent = '◎ 定位目前位置';
          }
          const reason =
            err.code === 1
              ? '您已拒絕位置存取權限'
              : err.code === 2
                ? '目前無法取得定位訊號'
                : '定位請求逾時';
          setMapFeedback(`定位失敗（${reason}），您仍可使用下方縣市、行政區與關鍵字查詢。`);
        },
        { enableHighAccuracy: false, timeout: 8000, maximumAge: 60000 }
      );
    }

    clearLocateBtn.addEventListener('click', () => {
      state.userLocation = null;
      clearLocateBtn.hidden = true;
      setMapFeedback('已清除目前位置標記，清單恢復依縣市地理順序排列。');
      applyFilterAndRender();
    });

    resetBtn.addEventListener('click', () => {
      state.city = '';
      state.district = '';
      state.keyword = '';
      citySelect.value = '';
      kwInput.value = '';
      syncDistrictOptions();
      setFeedback('已重設縣市、行政區與關鍵字篩選。');
      applyFilterAndRender();
    });

    activeCleanup = () => {
      isMounted = false;
      markerById.clear();
      if (mapInstance) {
        try {
          mapInstance.remove();
        } catch {
          // ignore
        }
        mapInstance = null;
      }
      markerLayer = null;
      userMarker = null;
    };

    // 並行初始化本地資料與 Leaflet 地圖
    initData();
    initMap();
  },

  unmount() {
    if (typeof activeCleanup === 'function') {
      activeCleanup();
      activeCleanup = null;
    }
  },
};
