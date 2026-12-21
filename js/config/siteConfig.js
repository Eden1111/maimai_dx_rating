/**
 * 網站基本設定檔（集中管理佔位文字與全域預設值）
 *
 * [TODO: 自訂修改處]
 * 後續決定正式網站名稱與說明後，直接修改此檔案中的文字即可，
 * 不需要逐一修改各個模組檔案。
 */
export const SITE_CONFIG = Object.freeze({
  // [TODO: 自訂修改處] 瀏覽器分頁標題（<title>）
  pageTitle: 'maimai資料查詢與個人數據分析',

  // [TODO: 自訂修改處] 頂部導覽列與首頁顯示的主標題
  siteTitle: 'maimai資料查詢與個人數據分析',

  // [TODO: 自訂修改處] 頁尾資訊
  footerText: '第八組',

  // 預設首頁路由
  defaultRoute: '/',

  // 模組分類標籤清單（供註冊表與首頁分類篩選／顯示使用）
  categories: Object.freeze({
    OVERVIEW: '核心總覽',
    LOOKUP: '資料查詢',
    CALCULATOR: '計算工具',
    DATA: '資料管理',
    EXTENSION: '預留擴充',
  }),
});
