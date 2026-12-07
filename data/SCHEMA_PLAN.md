# `data/` 靜態資料欄位規劃說明

本文件僅作為**階段一的資料架構規劃備忘**，供階段二（純前端核心功能）與階段四（自動讀取成績）建立靜態資料檔與匯入匯出格式時參考。階段一不預載真實外部 API 資料或完整曲庫。

---

## 1. 預計存放的靜態檔案清單（階段二建立）

| 檔案路徑 | 用途說明 |
| --- | --- |
| `data/songs.json` | 曲庫主資料（曲名、作曲者、分類、版本與各難度定數資訊） |
| `data/rating-rules.json` | Rating 計算門檻與倍率係數對照表（方便日後版本調整免改核心邏輯） |
| `data/sample-scores.json` | 範例個人成績 JSON（供測試匯入匯出與試算介面使用） |

---

## 2. 曲目資料欄位規劃（`songs.json` 草案）

```json
{
  "schemaVersion": "1.0.0",
  "updatedAt": "YYYY-MM-DD",
  "songs": [
    {
      "id": "song-unique-id",
      "title": "曲目名稱",
      "artist": "作曲者",
      "category": "分類標籤",
      "version": "收錄版本",
      "bpm": 180,
      "charts": [
        {
          "chartType": "standard",
          "difficulty": "MASTER",
          "levelLabel": "13+",
          "constant": 13.7,
          "noteCount": 850
        }
      ]
    }
  ]
}
```

### 欄位說明
- `schemaVersion`：結構版本號，確保未來欄位擴充時可相容舊檔。
- `id`：每首曲目唯一識別鍵，作為成績資料與曲庫關聯的主鍵。
- `charts[]`：單曲對應之各難度譜面陣列，包含難度名稱、顯示等級（`levelLabel`）與精確定數（`constant`）。

---

## 3. 個人成績匯入／匯出格式規劃（`scores` 草案）

供「成績匯入匯出」模組與階段四「自動讀取成績」共用之標準交換格式：

```json
{
  "schemaVersion": "1.0.0",
  "exportedAt": "YYYY-MM-DDTHH:mm:ssZ",
  "source": "manual | import | auto-sync",
  "player": {
    "name": "玩家名稱（選填）",
    "rating": 0
  },
  "records": [
    {
      "songId": "song-unique-id",
      "chartType": "standard",
      "difficulty": "MASTER",
      "achievement": 100.5000,
      "dxScore": 0,
      "fcStatus": "",
      "fsStatus": "",
      "updatedAt": "YYYY-MM-DDTHH:mm:ssZ"
    }
  ]
}
```

### 設計原則
- **純前端相容**：完全使用標準 JSON 格式，可直接由瀏覽器 `FileReader` / `Blob` 與 `localStorage` 處理，不依賴後端資料庫。
- **前後階段解耦**：階段二透過手動匯入匯出產出此格式，階段四實作自動讀取成績時，只要輸出相同結構並透過 `eventBus` 發送資料更新事件，即可無縫與現有模組整合。
