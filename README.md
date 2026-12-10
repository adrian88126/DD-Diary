# 🎵 DDDiary — VTuber 歌唱資料庫與時間軸彙整系統

[![AI Co-Developed](https://img.shields.io/badge/AI-Co--Developed-blueviolet?style=for-the-badge&logo=google-gemini)](https://github.com)
[![GitHub Pages](https://img.shields.io/badge/GitHub_Pages-Active-success?style=for-the-badge&logo=github)](https://pages.github.com)
[![Framework](https://img.shields.io/badge/Framework-Flask_3.x-blue?style=for-the-badge&logo=flask)](https://flask.palletsprojects.com/)

**DDDiary** 是一個專為 VTuber 設計的歌唱資料庫與歌單時間軸彙整系統。支援本地端進行資料庫管理、自動同步 YouTube、智慧解析時間軸，並可一鍵編譯打包為 100% 靜態、支援中英雙語切換、支援 Light/Dark 主題的靜態網頁，免費託管於 GitHub Pages 進行離線或線上分享。

---

## ✨ 核心亮點與功能

1. **高質感玻璃大廳 (Lobby)**
   * **簡約現代設計**：首頁採用高質感的 Glassmorphism（玻璃摩登風）卡片網格，捨棄雜亂的代表色與大頭貼，統一使用優雅的紫色霓虹光芒。
   * **全站數據快照**：頂部即時顯示收錄歌曲數、歌唱紀錄數、關聯影片數。
   * **光暗主題切換**：完美支援深色（Dark）與淺色（Light）模式，並帶有滑順的過渡動畫。
   * **側邊欄週表牆**：點擊可展開全主播週表行程，點選週表圖片可開啟大圖輪播燈箱。

2. **個人歌唱專頁與公開分享**
   * **多分流分頁系統**：將「拿手歌單」、「歌回紀錄」、「其他影片（直播/雜談）」、「歌回時間軸（帶秒數跳轉）」、「MV 影片」與「精選切片（Clips）」分類呈現。
   * **多維度即時過濾**：在「精選切片」與「其他影片」中，支援頂部搜尋列關鍵字與標籤膠囊（歌唱、連動、雜談、遊戲、ASMR、迷因）及剪輯師即時多重篩選。
   * **平滑視覺細節**：過長的個人簡介採用 `linear-gradient` 底端淡出遮罩，避免文字被直接截斷的突兀感。

3. **精選切片管理與 YouTube 爬蟲匯入**
   * **播放清單一鍵抓取 (Playlist Import)**：直接貼上 YouTube 播放清單網址，自動批次擷取影片 Metadata。
   * **AI 智慧標籤與主播辨識**：自動掃描影片標題，識別預選標籤、關聯歌曲庫以及匹配多語言主播名稱。
   * **剪輯師管理 (Clip Authors)**：支援自動從頻道網址或影片辨識並建立剪輯師作者資料。

4. **強大後台管理面板**
   * **表格即時點擊排序 (Sortable Tables)**：所有管理表格均支援點擊表頭進行文字、數值、日期與秒數的多型態升降序切換。
   * **深度批次操作 (Bulk Actions)**：切片、歌曲與影片清單均支援多選勾選框、全選、批次刪除，以及一鍵批次修改作者、標籤（覆蓋/追加/移除）、關聯主播與歌曲。
   * **時間軸分割工具**：貼上 YouTube 留言區的原始文字（如 `1:20:10 歌名`），智慧型批次解析並建立演唱紀錄。
   * **重複資料健康診斷**：內建歌手與歌曲的模糊重複比對與一鍵合併工具。

5. **一鍵靜態雙語打包**
   * 本地進行資料同步與新增後，一鍵執行編譯腳本，即可輸出支援 **中文/英文雙語切換** 且相容 `file:///` 離線雙擊開啟的靜態網站。

---

## 🛠️ 技術棧

* **後端**：Python 3.10+ / Flask 3.x / SQLAlchemy 2.x / 自研 JSON 多國語系 (`app/i18n.py`) / Flask-WTF CSRF / SQLite
* **前端**：Vanilla HTML5 / Vanilla CSS (Theme Variables) / Vanilla JavaScript (傳統腳本加載，100% 避免 `type="module"` 的本地 CORS 封鎖)
* **打包**：Jinja2 Static Generator

---

## 🚀 本地開發與後台管理

### 1. 安裝環境與套件
```bash
pip install -r requirements.txt
```

### 2. 啟動 Flask 伺服器 (本地管理與登錄)
```bash
python run.py
```
訪問 **`http://127.0.0.1:5000/`**。
* 點擊右上角「登入」（帳號／密碼讀取自 `.env` 中的 `ADMIN_USERNAME` / `ADMIN_PASSWORD`；首次使用請複製 `.env.example` 為 `.env` 並設定強密碼。未設定時後台登入一律拒絕，密碼過弱時啟動會顯示警告；同一 IP 連續失敗 5 次會鎖定 15 分鐘），進入後台進行主播管理、歌曲資料登錄、YouTube 影片同步與時間軸解析。

### 3. YouTube 影片與直播存檔同步 (CLI 指令)
除了在後台介面點擊「同步影片」之外，您也可以透過終端機腳本進行背景批次同步：
```bash
# 快速同步所有 VTuber 的最新 5 部影片（推薦平時快速更新）
python sync_cli.py --limit 5

# 已畢業／暫停的主播：在後台主播編輯表單把「同步狀態」設為「停止更新」，同步時就會自動略過
# 臨時排除特定 VTuber (支援名稱關鍵字或 ID，可用逗號分隔)
python sync_cli.py --limit 5 --exclude 7
python sync_cli.py --exclude "Neon,7"

# 連同「停止更新」的主播一起同步
python sync_cli.py --include-all

# 同步指定 VTuber (例如 ID 為 1) 的最新 10 部影片
python sync_cli.py --vtuber 1 --limit 10

# 完整同步所有 VTuber 的全部影片存檔（影片量較多時可能耗時數分鐘）
python sync_cli.py
```

### 4. 系統健康自檢與自動化測試 (CLI 指令)
在推送或發布前，可透過 CLI 進行全系統健康度診斷與整合測試：
```bash
# 執行全系統資料庫深度健檢報告 (Health Diagnostics)
python run_tests.py --diagnose

# 執行全站四大自動化測試套件 (Database, API, DOM/JS, Static Build)
python run_tests.py
```

### 5. 一鍵編譯為靜態網頁
當您在本地後台更新了資料庫內容後，執行打包指令：
```bash
python build_static.py
```
這會自動清空並將最新的 SQLite 資料渲染成靜態 HTML，中英文版檔案會完全輸出在 **`docs/`** 目錄下。

### 6. 一鍵打包並發布至 GitHub (Windows 雙擊腳本)
若您在 Windows 上管理資料庫，直接在專案根目錄**雙擊執行 `deploy.bat`** 即可：
* 自動偵測 `.venv` 虛擬環境，先執行 `python db_sync.py dump` 將 `vtuber_songs.db` 匯出為可 diff 壓縮的純文字快照 **`database_dump.sql`**。
* 接著執行 `python db_sync.py diff` 顯示**本次資料變動摘要**（與上次提交的快照相比：各表新增／刪除／修改筆數、各主播新增的歌唱紀錄、新影片與新歌曲），確認後才繼續；若偵測到資料被刪除，必須輸入 `Y` 才會發布。平時也可單獨執行此指令檢查。
* 執行 `run_tests.py` 完成全系統測試（測試一律使用暫存的資料庫副本與暫存打包資料夾，不會改動正式資料庫或 `docs/`），通過後再執行 `build_static.py` 輸出雙語靜態網頁至 `docs/`。
* 可輸入自訂更新說明（或直接按 Enter 使用預設 Commit 訊息）。
* 依白名單 `git add` 加入程式碼、`docs/` 與 `database_dump.sql`（不追蹤二進位 `.db` 與本機 `reports/`），自動 `git commit` 並直接 `git push` 上傳至 GitHub！
* 若於新電腦首次 Clone 專案、目錄尚無 `vtuber_songs.db`，雙擊 `start.bat` / `sync.bat`（或手動執行 `python db_sync.py restore --if-missing`）會自動從 `database_dump.sql` 還原完整資料庫。

---

## 🌐 部署至 GitHub Pages

1. 將本專案推送（Push）至您的 GitHub 儲存庫。
2. 前往 GitHub 儲存庫的 **Settings** ➡️ **Pages**。
3. 在 **Build and deployment** 下將 Source 設定為 `Deploy from a branch`。
4. **Branch** 選擇 `main` (或您的主分支)，資料夾指定為 `/docs`，點擊 **Save**。
5. 稍等一分鐘，即可在線上造訪您的 VTuber 歌唱存檔網站！

---

## 📚 專案開發手冊與系統架構

本專案將詳細的技術規格與開發指引收納於 [`manuals/`](manuals/) 目錄下：
* 📖 [**PROJECT_MANUAL.md (專案開發與架構手冊)**](manuals/PROJECT_MANUAL.md)
* 🗄️ [**DATABASE.md (資料庫設計手冊)**](manuals/DATABASE.md)
* 📡 [**API_SPEC.md (後端 API 規格書)**](manuals/API_SPEC.md)
* 🏗️ [**BUILD_PROCESS.md (靜態編譯與打包原理)**](manuals/BUILD_PROCESS.md)

---

## 📄 開源授權與使用聲明

本專案採用 **MIT 授權條款 (MIT License)** 開源。
歡迎自由 Clone、Fork 或拷貝修改本專案，應用於您喜愛的主播（VTuber）個人歌唱存檔與時間軸彙整展示！

*AI Co-Developed with Google Gemini AI (Antigravity)*
