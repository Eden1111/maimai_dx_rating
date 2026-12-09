# 專案檔案功能說明與文字修改指南（FILE_GUIDE）

本文件整理目前專案內**每一份檔案的用途**，並提供**「常見簡單文字修改速查表」**，方便您直接打開檔案修改標題、按鈕名稱、公告、連結或說明文字，而不用翻遍所有程式碼。

---

## 一、最常修改的簡單文字速查表

> 小技巧：在 VS Code 或記事本打開對應檔案後，按 `Ctrl + F` 搜尋「要找的關鍵字／欄位」，修改引號 `'...'` 或 `"..."` **裡面的文字**即可！

| 您想修改的文字內容 | 要打開的檔案 | 要找的欄位或關鍵字 |
| --- | --- | --- |
| **網站分頁名稱、主標題、副標題、頁尾文字** | `js/config/siteConfig.js` | `pageTitle`、`siteTitle`、`siteSubtitle`、`footerText`、`categories`（有標註 `[TODO: 自訂修改處]`） |
| 網頁剛載入瞬間的初始瀏覽器標題與頁尾 | `index.html` | `<title>` 與 `#app-footer-text`（建議與 `siteConfig.js` 同步修改） |
| **頂部導覽列的分頁名稱、簡介、排列順序** | 各模組的 `modules/<模組>/index.js` 最上方 | `title: '...'`（分頁名稱）、`description: '...'`（首頁卡片簡介）、`order: 數字`（越大越右邊） |
| **首頁** 階段標籤、提示字、區塊大標 | `modules/home/index.js` | `階段二：純前端核心功能`、`功能模組總覽` |
| **曲庫查詢頁** 標題、篩選標籤、按鈕文字 | `modules/songs/index.js` | `曲庫查詢`、`加入成績`、`更新成績`、`我的最愛` |
| **譜面詳細彈窗** 欄位標題（別名／標籤／扣分表等） | `modules/songs/detailModal.js` | `別名與譜面標籤`、`達成率評價對應 Rating`、`失分表` |
| **Rating 與 B50 試算頁** 標題、篩選按鈕、表格欄名 | `modules/rating/index.js` | `Rating 與 B50 試算`、`條件篩選 B50`、`匯出 B50 圖片` |
| **B50 匯出圖片** 標題、卡片文字、頁尾時間標籤 | `modules/rating/b50ImageExporter.js` | `maimai DX B50 Summary`、`遊玩 `、`產生時間：` |
| **成績匯入匯出頁** 按鈕文字（如「點擊匯入」）、教學文字 | `modules/data-transfer/index.js` | `點擊匯入`、`匯出成績備份`、`如何從官網` |
| **機台地圖頁** 標題、維護時間公告、外部連結 | `modules/slot-1/index.js` | `EXTERNAL_MAP_URL`、維護時間提醒（亦可於 `data/arcades.json` 修改 `maintenanceNotice`） |
| **新增／修改台灣機台店家資料與維護時間** | `data/arcades.json` | `maintenanceNotice`（維護公告）、`arcades` 陣列內的店名／地址／座標 |
| **成績分析頁** 標題、5 個分析分頁名稱與說明 | `modules/slot-2/index.js` | `TAB_OPTIONS`、各區塊標題與說明文字 |
| **實用連結頁** 新增／修改網站名稱、網址、介紹 | `data/useful-links.json` | `links` 陣列內的 `title`、`url`、`category`、`description`、`buttonText` |
| **國際服現行版本或特定歌曲版本差異** | `data/intl-version-overrides.json` | `latestVersion`（目前 `CiRCLE PLUS`）、`songVersionOverrides` |
| **手動增減內建歌曲別名與譜面標籤** | `data/song-meta.json` | `aliases`（曲名別名）、`chartTags`（譜面標籤） |
| **手機／平板書籤執行時的進度與提示文字** | `bookmarklet-runner.js` | `maimai DX 成績匯出小工具`、`下載 JSON 檔`、`一鍵複製 JSON` |
| **電腦版 F12 Console 腳本的提示文字** | `js/utils/maimaiNetExtractor.js` | `DESKTOP_CONSOLE_SCRIPT` 與 `buildMobileBookmarkletCode` 內的提示字 |

---

## 二、全專案檔案功能一覽

### 1. 根目錄檔案
| 檔案路徑 | 功能說明 | 是否適合自行修改文字 |
| --- | --- | --- |
| `index.html` | 網站唯一入口 HTML，載入 CSS 與 `js/main.js`，含初始 `<title>` 與頁尾佔位。 | ✅ 可改 `<title>` 與初始頁尾 |
| `bookmarklet-runner.js` | 手機／平板書籤小工具執行主體（抓取官網玩家 ID、最近 50 首、全 5 難度成績與全部已遊玩歌曲遊玩次數）。 | ⚠️ 可改中文提示字，勿動抓取邏輯 |
| `PROJECT_RULES.md` | 專案最高開發守則（四階段規範、純前端原則、禁止改動 `test.html`）。 | 📝 規範文件 |
| `FILE_GUIDE.md` | **本檔案**：各檔案功能標註與簡單文字修改速查指南。 | 📝 說明文件 |
| `plan.md` | 專案初期規劃筆記。 | 📝 參考文件 |
| `.nojekyll` | 空檔案，讓 GitHub Pages 直接提供所有靜態檔案而不經 Jekyll 處理。 | ❌ 勿刪除 |
| `.gitignore` | Git 忽略清單（已忽略 `test.html`，避免誤上傳個人測試檔）。 | ❌ 通常不需更動 |
| `test.html` | 您個人專用的本地測試檔（依規範嚴禁 AI 改動）。 | 👤 由您自行管理 |

### 2. 樣式目錄（`css/`）
| 檔案路徑 | 功能說明 | 是否適合自行修改 |
| --- | --- | --- |
| `css/wireframe.css` | 階段一～二使用的極簡線框樣式表與手機／平板／電腦響應式排版（階段三才會進行主題美化）。 | ⚠️ 可微調字體大小或間距 |

### 3. 核心架構與設定（`js/`）
| 檔案路徑 | 功能說明 | 是否適合自行修改文字 |
| --- | --- | --- |
| `js/config/siteConfig.js` | **全站基本文字設定檔**（網站標題、副標題、頁尾、模組分類標籤名稱）。 | ✅ **最推薦由此修改站名與頁尾** |
| `js/main.js` | 網站啟動入口：註冊所有模組、初始化事件匯流排、導覽列、路由與全域譜面詳情檢視器。 | ❌ 程式架構核心 |
| `js/core/eventBus.js` | 跨模組事件匯流排（成績更新、設定變更、最愛更新時即時通知各頁面重繪）。 | ❌ 程式核心 |
| `js/core/registry.js` | 模組註冊表，統一管理各分頁的 `id`、`title`、`route`、`order` 與啟用狀態。 | ❌ 程式核心 |
| `js/core/router.js` | 純前端 Hash 路由器（處理 `#/songs`、`#/rating` 等分頁切換）。 | ❌ 程式核心 |
| `js/core/navbar.js` | 依模組註冊表動態產生頂部水平導覽列與手機漢堡選單。 | ⚠️ 僅含少量 ARIA／選單按鈕文字 |
| `js/core/sheetDetailViewer.js` | 全站共用的「點擊歌名開啟譜面詳情彈窗」元件（B50、成績分析、曲庫共用）。 | ❌ 程式核心 |

### 4. 資料服務與計算核心（`js/services/` 與 `js/utils/`）
| 檔案路徑 | 功能說明 | 是否適合自行修改 |
| --- | --- | --- |
| `js/services/dxdataService.js` | 串接公開曲庫 API、欄位瘦身、24 小時 `localStorage` 快取、離線備援與國際服版本覆寫。 | ❌ 程式邏輯 |
| `js/services/ratingCalculator.js` | maimai DX 單曲 Rating 公式、AP+1 開關、B35/B15 判定與條件篩選 B50 引擎。 | ❌ 計分核心 |
| `js/services/scoresStore.js` | 本機 `localStorage` 成績儲存、JSON 匯出／匯入合併模式、最近 50 首紀錄與範例成績載入。 | ❌ 資料核心 |
| `js/services/settingsStore.js` | 儲存區域（INTL/JP，含 IP 偵測）、現行版本覆寫、B15 範圍、AP+1 與每頁筆數設定。 | ❌ 設定核心 |
| `js/services/favoritesStore.js` | 本機「我的最愛」（歌曲層級與譜面層級愛心）持久化管理。 | ❌ 資料核心 |
| `js/services/songMetaService.js` | 整合內建別名／標籤、DXRating 公開標籤、自動衍生標籤與使用者自訂別名／標籤。 | ❌ 資料核心 |
| `js/services/sheetAnalytics.js` | 譜面扣分分析（TAP/HOLD/SLIDE/TOUCH/BREAK GREAT/GOOD/MISS 扣分、DX 分數星等與 SSS+～C 對應 Rating）。 | ❌ 計算核心 |
| `js/services/playAnalyzer.js` | 成績分析 5 大演算法（投幣分組、最近常玩、可能卡關、差一些達標、B50 推分建議）。 | ⚠️ 內有分析門檻常數（如 0.3%、0.15%） |
| `js/services/arcadeService.js` | 載入 `data/arcades.json`，提供縣市／行政區聯動篩選、關鍵字搜尋與 GPS 距離排序。 | ❌ 資料核心 |
| `js/utils/maimaiNetExtractor.js` | 集中管理「電腦版 F12 Console 擷取腳本」與「手機／平板極短書籤載入器產生函式」。 | ⚠️ 可修改腳本內顯示的中文訊息 |
| `js/utils/zhConverter.js` | 簡體轉繁體（OpenCC + 內建詞庫）與繁簡／日文漢字互通搜尋正規化工具。 | ⚠️ 內含音遊專有名詞詞庫可擴充 |

### 5. 各功能分頁模組（`modules/`）
| 檔案路徑 | 對應分頁 | 功能說明 |
| --- | --- | --- |
| `modules/home/index.js` | 首頁（`#/`） | 顯示網站主標題、副標題與所有已啟用功能的總覽入口卡片。 |
| `modules/songs/index.js` | 曲庫查詢（`#/songs`） | 歌曲展開列表、多條件篩選（含宴會場專區、BPM、定數、我的最愛）、搜尋與快速記分彈窗。 |
| `modules/songs/sorters.js` | 曲庫查詢 | 曲庫排序方式清單（定數高低、BPM 高低、曲名等，可擴充）。 |
| `modules/songs/detailModal.js` | 譜面詳情彈窗 | 點擊任一譜面／歌名跳出的詳細視窗（曲師、譜師、BPM、別名／標籤編輯、扣分表、Rating 對照表）。 |
| `modules/rating/index.js` | Rating 試算（`#/rating`） | 區域／版本／AP+1 設定、單曲即時試算、條件篩選 B50、B15/B35/候補表格與圖片匯出視窗。 |
| `modules/rating/b50ImageExporter.js` | B50 圖片匯出 | 純前端 Canvas 2D 產生高解析度 B50 PNG（含遊玩次數，已預留階段三美術主題 Hook）。 |
| `modules/data-transfer/index.js` | 成績匯入匯出（`#/data-transfer`） | JSON 匯出／「點擊匯入」還原、手機書籤與電腦 Console 擷取教學、範例資料與曲庫快取管理。 |
| `modules/slot-1/index.js` | 機台地圖（`#/arcade-map`） | 台灣 maimai DX 互動地圖（Leaflet + OSM）、地圖內定位按鈕、縣市／行政區篩選與下方店鋪文字清單。 |
| `modules/slot-1/leafletLoader.js` | 機台地圖 | 動態按需載入 Leaflet.js 套件（進地圖頁才載入，不拖慢其他頁面）。 |
| `modules/slot-2/index.js` | 成績分析（`#/analysis`） | 顯示 5 大個人成績分析頁籤（投幣分組、最近常玩、可能卡關、差一些達標、推分建議）。 |
| `modules/slot-3/index.js` | 實用連結（`#/links`） | 讀取 `data/useful-links.json` 並呈現分類篩選與外連按鈕卡片。 |

### 6. 本地靜態資料檔（`data/`）
| 檔案路徑 | 功能說明 | 是否適合自行修改 |
| --- | --- | --- |
| `data/useful-links.json` | 實用連結頁的所有網站名稱、分類、網址與介紹文字。 | ✅ **非常適合直接增減網站連結** |
| `data/arcades.json` | 全台 93 間 maimai DX 設置店鋪資料、維護時間公告與資料來源標註。 | ✅ **可直接增減店家或改維護時間** |
| `data/intl-version-overrides.json` | 國際服現行版本設定（`CiRCLE PLUS`）與少數日服／國際服版本不同歌曲的覆寫表。 | ✅ **改版時可直接更新現行版本名稱** |
| `data/song-meta.json` | 內建台灣常用歌曲別名與譜面標籤（繁體中文）。 | ✅ **可直接補充常見別名或標籤** |
| `data/songs-fallback.json` | 離線或公開 API 異常時的 61 首內建備援曲庫（含舊版、現行版、日版限定與宴會場）。 | ⚠️ 備援測試用，通常不需手動編輯 |
| `data/sample-scores.json` | 「一鍵載入範例測試成績」使用的 55 筆範例成績資料。 | ⚠️ 測試用，通常不需手動編輯 |
| `data/SCHEMA_PLAN.md` | 曲庫與成績資料結構欄位規劃說明文件。 | 📝 技術文件 |

---

## 三、自行修改文字的安全小守則

1. **只改引號裡面的文字**：在 `.js` 檔中，請保留原本的單引號 `'...'`、雙引號 `"..."` 或反引號 `` `...` ``，不要刪掉結尾的逗號 `,` 或分號 `;`。
2. **不要改動英文字段名稱**：例如 `{ id: 'rating', title: 'Rating 試算' }`，只改 `'Rating 試算'` 即可，不要改 `id` 或 `route`。
3. **修改 `.json` 檔的注意事項**：JSON 必須全部使用雙引號 `"..."`，且陣列或物件的**最後一項後面不可多加逗號**。
4. **改完後怎麼測試與上傳到網站**：
   - 在專案資料夾啟動本地預覽伺服器後，用瀏覽器開 `http://localhost:8000` 確認畫面無報錯。
   - 確認沒問題後，在 PowerShell 依序執行以下指令即可更新 GitHub Pages 線上版：
     ```powershell
     git add .
     git commit -m "chore: update UI text"
     git push origin main
     ```
   - 推送後約等待 1～2 分鐘，在線上網頁按 `Ctrl + Shift + R` 強制重新整理就會看到最新文字。
