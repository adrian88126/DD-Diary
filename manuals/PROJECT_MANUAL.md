# VTSong Database — 專案開發與架構手冊 (PROJECT_MANUAL.md)

> **文件版本：** v2.6 | 建立時間：2026-08-12  
> **專案位置：** `VTSong_Database`（專案根目錄）  
> **部署目標：** GitHub Pages（靜態雙語託管）+ 本地 Flask 伺服器（動態資料管理與 YouTube 同步）

---

## 1. 專案開發導覽

為了方便開發與維護，本手冊已將核心章節進行拆分與職責分工。請根據您的開發需求參閱以下分流手冊：

* 📂 [**DATABASE.md (資料庫設計手冊)**](DATABASE.md)：包含資料庫 Schema 欄位、主外鍵關聯以及資料初始化機制。
* 📂 [**API_SPEC.md (後端 API 規格書)**](API_SPEC.md)：後端 REST API 接口定義、JSON 傳輸 Payload 格式以及後台 AJAX 操作。
* 📂 [**BUILD_PROCESS.md (靜態編譯與打包原理)**](BUILD_PROCESS.md)：說明靜態預渲染（Jinja2）、多國語系生成、CORS 去模組化離線相容以及 `lobby_url` 動態路由。

---

## 2. 目錄結構與模組職責說明

```
VTSong_Database/
│
├── run.py                     # Flask 應用程式進入點 (監聽 5000 端口)
├── build_static.py            # 靜態網站中英雙語打包腳本
├── db_sync.py                 # SQLite <-> database_dump.sql 純文字版控匯出/還原工具
├── init_db.py                 # 資料庫初始化（依 ORM 模型建表）與種子資料腳本
├── sync_cli.py                # YouTube 影片同步 CLI 工具
├── run_tests.py               # 系統測試套件入口
├── requirements.txt           # Python 依賴套件
├── database_dump.sql          # 純文字 SQL 資料庫快照（隨 Git 版控同步）
├── vtuber_songs.db            # 本機 SQLite 主資料庫（已列入 .gitignore，由 database_dump.sql 同步）
│
├── manuals/                   # 專案架構與開發技術手冊
│   ├── PROJECT_MANUAL.md      # 專案總體手冊
│   ├── DATABASE.md            # 資料庫設計手冊
│   ├── API_SPEC.md            # API 規格書
│   └── BUILD_PROCESS.md       # 靜態打包原理
│
├── app/
│   ├── __init__.py            # Flask 應用工廠與 extensions 初始化
│   ├── config.py              # 設定管理 (環境變數、Session Cookie 安全設定、50MB 上傳限制與資料庫連結)
│   ├── extensions.py          # SQLAlchemy、LoginManager、Flask-WTF CSRFProtect 實體定義
│   ├── i18n.py                # 輕量 JSON 多國語系語系選擇與 mtime 快取邏輯
│   ├── locales/               # 語系翻譯對照字典 JSON (zh.json, en.json，100% 鍵值對齊)
│   │
│   ├── models/                # SQLAlchemy 資料表模型
│   │   ├── vtuber.py          # VTuber 主播
│   │   ├── song.py            # 歌曲
│   │   ├── artist.py          # 歌手
│   │   ├── video.py           # 影片/直播
│   │   ├── record.py          # 演唱歷史紀錄
│   │   ├── activity.py        # 里程碑/大事記
│   │   ├── clip.py            # 剪輯創作者 (ClipAuthor) 與精選切片 (Clip)
│   │   └── association.py     # 多對多關係表 (song_artists, record_vtubers, clip_vtubers)
│   │
│   ├── services/              # 主要業務邏輯
│   │   ├── artist_service.py  # 原唱歌手 CRUD 與全站歌手歌單跨主播彙整
│   │   ├── share_service.py   # 主播個人頁共用資料序列化 (動態頁面與靜態打包共用)
│   │   ├── vtuber_service.py  # 主播資料增刪與社群連結轉檔同步
│   │   ├── youtube_service.py # YouTube API 影片獲取與同步
│   │   └── clip_service.py    # 剪輯師管理、頻道/播放清單影片爬取與智慧自動標籤分類
│   │
│   ├── blueprints/            # Flask 路由藍圖
│   │   ├── main/routes.py     # 首頁大廳 (/) 與原唱歌手歌單 (/artists) 路由
│   │   ├── share/routes.py    # 主播專頁路由
│   │   ├── auth/routes.py     # 後台登入（失敗次數鎖定）與 POST 登出
│   │   ├── admin/             # 後台管理面板路由，依資源拆分：vtubers / songs / artists / videos / records /
│   │   │                      #   activities / diagnostics / backup / bulk / clip_authors / clips / playlist_import
│   │   └── api/               # REST API 各類別 CRUD 路由
│   │
│   ├── static/                # 前端靜態資源
│   │   ├── css/
│   │   │   ├── tokens.css     # 全站唯一 Design Tokens（色票、亮/暗主題、霓虹色、圓角與間距）
│   │   │   ├── base.css       # 全站基礎樣式與共用元件排版
│   │   │   ├── lobby.css      # 大廳首頁專屬樣式與 RWD 版面
│   │   │   ├── artists.css    # 原唱歌手歌單專頁專屬樣式與 RWD 版面
│   │   │   └── share.css      # 主播分享頁排版樣式 (修正時間軸靠右)
│   │   └── js/
│   │       ├── ui.js          # 共用 UI 函式（Toast、光暗切換、漢堡選單控制，全域掛載）
│   │       ├── lobby.js       # 大廳首頁互動（輪播、週表燈箱、主播搜尋，全域掛載）
│   │       ├── artists.js     # 全站原唱歌手歌單互動與跨主播內建播放器（全域掛載）
│   │       ├── share.js       # 個人頁面互動（燈箱、日曆、快捷過濾、播放，全域掛載）
│   │       ├── export_excel.js # 精美 Excel (.xlsx) 多工作表互聯匯出與設定彈窗（按需載入 ExcelJS）
│   │       └── admin.js       # 後台管理行為（表頭排序、行內編輯、批次操作）
│   │
│   └── templates/             # Jinja2 模板
│       ├── base.html          # 通用導覽列、多國語系下拉式選單與 Toast 容器
│       ├── main/
│       │   ├── lobby.html     # 大廳頁面 (繼承 base.html，帶有數據快照與週表牆)
│       │   └── artists.html   # 全站原唱歌手歌單專頁 (多語言/QID 檢索與跨主播歌單)
│       ├── share/
│       │   └── profile.html   # 主播公開專頁 (多分頁切換、精選切片條件渲染、帶時間軸播放)
│       ├── auth/
│       │   └── login.html     # 後台登入表單
│       └── admin/
│           ├── dashboard.html # 後台管理主介面
│           ├── clip_authors.html # 剪輯師管理與爬取觸發
│           ├── clips_pending.html # 待審核影片標題智慧預測與批次匯入
│           ├── clips_playlist_import.html # 播放清單匯入頁面 (貼網址 → 抓取 → 預覽 → 匯入)
│           ├── clips.html     # 已匯入切片列表管理
│           └── styleguide.html # UI 參考頁 (/admin/styleguide：Design Tokens 與共用元件展示，不打包)
│
└── docs/                      # GitHub Pages 靜態網站輸出目錄
```

---

## 3. 前端 JS 核心元件職責

為了確保本地直接雙擊 HTML 檔案瀏覽（`file:///` 協定）時不被瀏覽器的 CORS 政策封鎖，專案採用**去模組化**的傳統腳本載入，函式均掛載於 `window` 物件下：

### A. `app/static/js/ui.js` (全域 UI 與互動)
* **Toast 提示**：`window.showToast(message, type = 'success')`，在畫面右下角呈現淡入淡出通知。
* **時間轉換**：`window.formatSeconds(seconds)`，將秒數轉換為 `HH:MM:SS` 格式。
* **主題切換**：自動載入 `localStorage` 的 `theme` 設定。當 `#theme-toggle` 按鈕被點選時，在 `html` 上切換 `data-theme="light"` 屬性並寫入快取，觸發 smooth 過渡背景切換。
* **手機版選單**：偵測並綁定 `.hamburger` 按鈕，點選時切換 `.nav-links` 的 `active` 狀態，控制抽屜開關。

### B. `app/static/js/artists.js` (原唱歌手歌單專頁行為)
* **多語言與 Wikidata QID 檢索**：支援比對 `name_main` / `name_en` / `name_ja` / `name_zh` / `name_romaji` / `wikidata_id` 以及旗下歌名，並支援依演唱次數、歌曲數、跨主播數、名稱排序與主播篩選。
* **歌手百科資訊與跨主播連播**：展示完整多語言別名與可外連之 `Wikidata QID` 徽章、分享特定歌手網址（`?artist=<id>`），並內建精簡 YouTube 播放器支援全歌單連播／隨機播放、系統 `Media Session` 鎖定畫面控制（上一首/下一首/播放/暫停）與一鍵跳轉至對應主播專頁時間軸。

### C. `app/static/js/share.js` (個人頁面核心行為)
* **影音同步播放、單曲直達分享與智慧電台控制**：
  * 調用 YouTube IFrame API 播放器，監聽特定歌曲的時間戳記，提供點擊後即時跳轉到指定秒數的播放功能，並整合 `navigator.mediaSession` 顯示曲目／原唱歌手資訊與媒體快捷控制。
  * **單曲直達分享連結 (`?play=影片ID&t=秒數`)**：播放器控制列提供「🔗 分享當前歌曲 (`shareCurrentSong`)」按鈕，一鍵複製帶有影片 ID 與秒數的專屬網址；任何人點開該網址即自動載入並跳轉播放該首歌曲片段。
  * **歌單演唱次數統計、多維度排序、雙向連結與一鍵複製歌名**：歌單分頁 (`renderRepertoire`) 自動統計每首歌的累計演唱次數 (`🔥 X 次`) 與最近演唱日期，支援「最常演唱 / 最近演唱 / 歌名排序」切換、安全 HTML/屬性跳脫 (`escapeHtml` / `escapeJsInAttr`)、點擊原唱歌手徽章雙向跳轉至 `/artists?artist=<id>` 歌單，並提供「📋 複製歌名 (`copySongTitle`)」按鈕方便觀眾直接複製去直播間點歌。
  * **歌手多語言即時搜尋**：歌單、歷史時間軸、電台播放清單與匯出篩選皆支援比對歌手的 `name_main` / `name_en` / `name_ja` / `name_zh` / `name_romaji`。
* **電台連續播放與隨機聽歌 (Radio Mode & Shuffle)**：
  * 支援背景連續自動播放模式（Autoplay Next），曲目結束自動平滑推進下一首歌。
  * 支援隨機聽歌（Shuffle Play），動態亂數選曲並記住已聽歷史防止重複。
  * 播放器底部整合控制列：提供上一首、播放/暫停、下一首、隨機播放開關與連續播放開關。
  * 頂部搜尋列旁新增「隨機電台聽歌」一鍵啟動按鈕。
  * 列表即時高亮播放中曲目，並搭配呼吸動態波形圖示。
* **大事記時間軸**：加載並渲染該主播的大事記與里程碑。
* **多功能週表燈箱**：控制 `#image-lightbox-modal`，支援點擊週表圖片放大、滾輪縮放、以及按鍵盤左右鍵切換多張圖片的輪播模式。
* **影片與切片即時過濾器**：
  * 「其他影片」Tab 支援「全部」、「雜談/單人」、「連動/合作」以及「短影音」分類過濾。
  * 「精選切片」Tab 支援「全部標籤」、「🎵 歌唱」、「🤝 連動」、「💬 雜談」、「🎮 遊戲」、「🎧 ASMR」、「🤪 迷因」與剪輯師多重過濾，並與頂端搜尋列的 `searchQuery`（標題、作者名稱、標籤）100% 即時聯動。

### C-2. `app/static/js/export_excel.js` (精美 Excel 多工作表互聯匯出)
* **匯出設定彈窗 (`openExportModal` / `runExportFromModal`)**：提供 `.xlsx`（精美 Excel）與 `.csv`（輕量純文字）雙格式切換，支援「全部紀錄 / 目前搜尋結果 / 僅我的最愛」三種範圍與工作表勾選。
* **按需載入 ExcelJS**：點擊下載 `.xlsx` 時才動態從 CDN（jsDelivr / cdnjs 雙備援）載入 ExcelJS，零首屏負擔，動態站與純靜態站皆可運行。
* **主播主題配色與跨工作表互聯**：自動由 `vtuber.theme_color` 演算三階色票，支援最多 7 張工作表（總覽統計、歌單總表、完整演唱紀錄、全部影片清單、精選切片、活動紀錄、我的最愛），表間以 Excel 內部超連結互相跳轉並附可直接點擊的 YouTube 時間軸超連結與完整網址。

### D. `app/static/js/admin.js` (後台管理核心行為)
* **多型態表頭排序 (Table Sorting)**：監聽所有 `th.sortable`，支援文字自然排序（中英日多語系）、純數字大小、日期（`YYYY-MM-DD`）以及時間戳記（`mm:ss` / `hh:mm:ss`）的即時升降序切換。
* **單元格雙擊行內編輯 (Inline Editing)**：雙擊表格單元格可原地切換為輸入框並發送 AJAX 儲存更新。
* **全域批次操作 (Bulk Actions)**：支援表格項目的多選勾選框、全選連動（僅勾選當前過濾可見項目），並調用批次刪除與批次修改 API。
* **快速鍵支援**：支援 `Esc` 關閉抽屜、`Ctrl+F` 或 `/` 聚焦搜尋列、`Alt+N` 快速開啟新增抽屜。

---

## 4. 本地開發與後台運作指引

1. **資料庫初始化**：首次執行前，請先執行 `python init_db.py` 建立 SQLite 資料庫。
2. **啟動 Flask 服務**：執行 `python run.py`。
3. **進入後台管理**：在瀏覽器中開啟 `http://127.0.0.1:5000/`，點選右上角 **Login** 登入（帳號／密碼讀取自 `.env` 之 `ADMIN_USERNAME` / `ADMIN_PASSWORD`，未設定時後台登入一律拒絕，密碼過弱（少於 8 字元、常見密碼或與帳號相同）時啟動會於終端機警告；登入採用 `hmac.compare_digest` 比對，同一 IP 連續失敗 5 次鎖定 15 分鐘，登出僅接受帶 CSRF Token 的 `POST`，且全後台與寫入 API 皆已啟用 Flask-WTF `CSRFProtect` 防護，並透過 `admin/layout.html` 自動於表單與 `fetch` 請求注入 CSRF Token），即可進入後台管理面版：
   * 點選 **VTubers** 可新增主播資料（支援直接貼上 YouTube 頻道網址或 @Handle 自動抓取名稱、簡介、Channel ID、頭像與封面），並可一鍵點選「同步影片」爬取 YouTube 最新存檔。
   * 點選 **演唱紀錄** 可使用「智慧時間軸分割工具」貼上留言區文字（如 `03:40 歌曲名稱`），一鍵解析並寫入資料庫：
     * 內建 YouTube 影音即時試聽播放器，點擊各列試聽按鈕 `▶` 即可精確跳轉至該秒數試聽校驗。
     * 支援各列單曲一鍵 `[-3s]` / `[+3s]` 秒數快速微調。
     * 提供全體時間軸批次校準工具列（全體 -3s / 全體 +3s / 自訂秒數統一平移）。
   * **統一化篩選與連續編輯體驗**：全後台表格（演唱紀錄、歌曲管理、切片、影片、主播等）全面支援 URL 狀態記憶。搜尋、篩選條件儲存後自動保留不歸零；編輯儲存後畫面自動平滑捲動回當前行並帶有柔光高亮動畫；表單抽屜支援「儲存並下一筆」連續流暢校對，以及 `Ctrl + Enter` 快捷儲存與未存檔手滑防呆。
   * **歌曲管理與即時歌手新增**：在 **Songs (歌曲管理)** 新增或編輯歌曲時，歌手下拉框支援直接在搜尋列中輸入全新歌手名稱按 Enter 即時建立並選取，或點擊「快速新增歌手」按鈕彈窗輸入，無需中斷離開歌曲頁面。
   * 點選 **Singing Streams (歌回管理)** 瀏覽所有已收錄的歌回直播，支援關鍵字即時搜尋、主播篩選與歌曲紀錄數篩選；若發現誤分類的非歌雜直播（純雜談、遊戲、連動）、精華剪輯或短影音，支援單筆「一鍵轉一般直播」、「變更分類下拉選單 (Clips / Short / MV / 週表)」，以及「批次轉為一般直播 / 批次轉為 Clips / 批次轉為 Short」；在「智慧時間軸分割工具」內部亦提供一鍵「非歌回（轉為一般直播）」按鈕，誤入時可立即移出並精確返回原篩選清單。
   * 點選 **Playlist Import** 可貼上 YouTube 播放清單網址，一鍵抓取清單內所有影片，支援多作者播放清單（自動識別每部影片獨立剪輯師並可個別更換/自訂輸入），且歌曲下拉選單支援直接輸入即時新增未收錄歌曲。
   * 點選 **精選切片** 支援多選勾選框、全選、批次刪除，以及一鍵批次修改「剪輯作者」、「標籤（覆蓋/追加/移除）」、「關聯主播」與「關聯歌曲」。
   * 點選 **Diagnostics (系統自檢)** 可檢視全系統健康評分（100分制），偵測重複歌曲/歌手（含基於 `wikidata_id` 的跨語系同義歌手偵測與一鍵合併）、無標籤切片、重複演唱紀錄等問題，並支援一鍵快速修復：
     * **資料庫備份與還原 (Database Backup & Restore)**：提供一鍵下載當前完整 SQLite 資料庫檔案 (`.db`)；支援一鍵上傳歷史備份檔還原，執行前系統會自動於 `backups/` 目錄建立安全快照，並自動重置連線確保資料完整。
4. **YouTube 影片背景同步（智慧增量省流模式）**：除了後台介面同步，亦可透過 CLI 腳本批次爬取（預設啟用本地 SQLite 已存檔快取比對，遇到已收錄影片自動停止往舊頁翻頁，且不重複下載舊片觀看頁校對日期，大幅節省流量）：
   * 智慧增量同步最新影片：`python sync_cli.py`（或搭配 `--limit 5`）
   * 強制完整重掃所有歷史影片與重新校對日期：`python sync_cli.py --full`
   * 後台主播表單的「同步狀態」設為「停止更新」的主播（如已畢業的星璃）會自動略過；臨時排除其他主播：`python sync_cli.py --limit 5 --exclude 霓羊`（連同停止更新的主播一起同步可加 `--include-all`）
   * 指定特定主播同步：`python sync_cli.py --vtuber <ID> --limit 10`
5. **終端機系統自檢與測試**：執行 `python run_tests.py --diagnose` 可在終端機直接印出全系統資料庫健康分析報告；執行 `python run_tests.py` 可跑完整自動化測試套件。
6. **一鍵靜態打包**：資料庫有更新後，在本機終端機中執行 `python build_static.py`。生成出的雙語靜態網頁成品將會儲存於專案根目錄的 `docs/` 下，直接推送至 GitHub 即可利用 GitHub Pages 進行公開託管。
7. **Windows 桌面雙擊工作流腳本 (`sync.bat` / `start.bat` / `test.bat` / `deploy.bat`)**：
   * `sync.bat`：雙擊自動抓取各活躍主播最新 5 部 YouTube 影片（略過標記為停止更新的主播）。
   * `start.bat`：雙擊自動啟動本地 Flask 伺服器並開啟瀏覽器進入「歌回管理（最新排序）」頁面。
   * `test.bat`：雙擊執行全系統 4 大模組自動化功能自檢。
   * `deploy.bat`：雙擊依序匯出純文字 `database_dump.sql` 快照、執行全系統測試與雙語靜態打包（未通過自動攔截），通過後以白名單 `git add` 提交並推送至 GitHub（內建 3 次自動重試機制）。
