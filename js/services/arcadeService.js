export const ARCADES_DATA_URL = './data/arcades.json';

// 依台灣地理順序排列（北 → 中 → 南 → 東）
const CITY_ORDER = Object.freeze([
  '基隆市',
  '台北市',
  '新北市',
  '桃園市',
  '新竹市',
  '新竹縣',
  '苗栗縣',
  '台中市',
  '彰化縣',
  '南投縣',
  '雲林縣',
  '嘉義市',
  '嘉義縣',
  '台南市',
  '高雄市',
  '屏東縣',
  '宜蘭縣',
  '花蓮縣',
  '台東縣',
  '澎湖縣',
  '金門縣',
  '連江縣',
]);

let cachedPayload = null;

/**
 * 載入本地台灣 maimai DX 機台設置店鋪 JSON
 */
export async function loadArcadesData() {
  if (cachedPayload) return cachedPayload;
  const response = await fetch(ARCADES_DATA_URL, { headers: { Accept: 'application/json' } });
  if (!response.ok) {
    throw new Error(`無法載入機台資料（HTTP ${response.status}）`);
  }
  const data = await response.json();
  if (!Array.isArray(data?.arcades)) {
    throw new Error('data/arcades.json 格式無效（缺少 arcades 陣列）');
  }
  cachedPayload = data;
  return cachedPayload;
}

/**
 * 取得所有已收錄的縣市清單與各縣市店數（依地理北到南排序）
 */
export function getCitiesSummary(arcades) {
  const counts = new Map();
  for (const item of arcades || []) {
    if (!item?.city) continue;
    counts.set(item.city, (counts.get(item.city) || 0) + 1);
  }
  const list = [...counts.entries()].map(([city, count]) => ({ city, count }));
  list.sort((a, b) => {
    const idxA = CITY_ORDER.indexOf(a.city);
    const idxB = CITY_ORDER.indexOf(b.city);
    const rankA = idxA >= 0 ? idxA : 999;
    const rankB = idxB >= 0 ? idxB : 999;
    if (rankA !== rankB) return rankA - rankB;
    return a.city.localeCompare(b.city, 'zh-Hant');
  });
  return list;
}

/**
 * 取得指定縣市下的行政區清單與各區店數
 */
export function getDistrictsSummary(arcades, city) {
  const counts = new Map();
  for (const item of arcades || []) {
    if (city && item.city !== city) continue;
    if (!item?.district) continue;
    counts.set(item.district, (counts.get(item.district) || 0) + 1);
  }
  return [...counts.entries()]
    .map(([district, count]) => ({ district, count }))
    .sort((a, b) => b.count - a.count || a.district.localeCompare(b.district, 'zh-Hant'));
}

/**
 * 以 Haversine 公式計算兩組經緯度間的直線距離（單位：公里）
 */
export function haversineDistanceKm(lat1, lng1, lat2, lng2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function formatDistanceKm(km) {
  if (!Number.isFinite(km)) return '';
  if (km < 1) return `${Math.round(km * 1000)} m`;
  return `${km.toFixed(1)} km`;
}

export function buildGoogleMapsUrl(arcade) {
  const query = encodeURIComponent(`${arcade.nameZh} ${arcade.address}`);
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

/**
 * 依縣市、行政區與店名／地址關鍵字篩選機台店鋪
 */
export function filterArcades(arcades, { city = '', district = '', keyword = '', userLocation = null } = {}) {
  const kw = String(keyword || '').trim().toLowerCase();

  const filtered = [];
  for (const arcade of arcades || []) {
    if (city && arcade.city !== city) continue;
    if (district && arcade.district !== district) continue;

    if (kw) {
      const hay = [
        arcade.city,
        arcade.cityShort,
        arcade.district,
        arcade.nameZh,
        arcade.nameEn,
        arcade.officialName,
        arcade.address,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      if (!hay.includes(kw)) continue;
    }

    const distanceKm =
      userLocation && Number.isFinite(arcade.lat) && Number.isFinite(arcade.lng)
        ? haversineDistanceKm(userLocation.lat, userLocation.lng, arcade.lat, arcade.lng)
        : null;

    filtered.push({
      ...arcade,
      distanceKm,
    });
  }

  if (userLocation) {
    filtered.sort((a, b) => {
      const dA = a.distanceKm ?? Infinity;
      const dB = b.distanceKm ?? Infinity;
      return dA - dB;
    });
  }

  return filtered;
}
