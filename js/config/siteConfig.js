/**
 * 網站基本設定檔（集中管理佔位文字與全域預設值）
 *
 * [TODO: 自訂修改處]
 * 後續決定正式網站名稱與說明後，直接修改此檔案中的文字即可，
 * 不需要逐一修改各個模組檔案。
 */
export const SITE_CONFIG = Object.freeze({
  // [TODO: 自訂修改處] 瀏覽器分頁標題（<title>）
  pageTitle: '[佔位] 專案名稱 - 靜態工具箱',

  // [TODO: 自訂修改處] 頂部導覽列與首頁顯示的主標題
  siteTitle: '[佔位] 網站主標題',

  // [TODO: 自訂修改處] 首頁顯示的副標題／網站定位說明
  siteSubtitle: '[佔位] 這裡是網站副標題說明，請於 js/config/siteConfig.js 修改為正式名稱與簡介。',

  // [TODO: 自訂修改處] 頁尾佔位資訊
  footerText: '[佔位] 頁尾資訊（請於 js/config/siteConfig.js 修改）',

  // 預設首頁路由
  defaultRoute: '/',

  // 模組分類標籤清單（供註冊表與首頁分類篩選／顯示使用）
  categories: Object.freeze({
    OVERVIEW: '核心總覽',
    LOOKUP: '資料查詢',
    CALCULATOR: '試算工具',
    DATA: '資料管理',
    EXTENSION: '預留擴充',
  }),
});
