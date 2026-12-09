@echo off
chcp 65001 >nul
title DDDiary - 自動抓取最新 YouTube 影片 (略過已停止更新的主播)

echo ============================================================
echo   DDDiary 主播 YouTube 最新影片同步工具 (sync.bat)
echo ============================================================
echo.

set "PY_BIN=python"
if exist ".venv\Scripts\python.exe" (
    set "PY_BIN=.venv\Scripts\python.exe"
    echo [*] 偵測到專案虛擬環境 (.venv)
) else (
    echo [i] 使用系統環境 Python
)

if not exist "vtuber_songs.db" (
    if exist "database_dump.sql" (
        echo [*] 偵測到本機尚無 vtuber_songs.db，正在從 database_dump.sql 自動還原...
        "%PY_BIN%" db_sync.py restore --if-missing
        if %ERRORLEVEL% neq 0 (
            echo [!] 資料庫自動還原失敗，請檢查 database_dump.sql！
            pause
            exit /b 1
        )
    )
)

echo.
echo [*] 正在抓取各活躍主播最新 5 部 YouTube 影片 (後台標記為停止更新的主播會自動略過)...
echo ------------------------------------------------------------
"%PY_BIN%" sync_cli.py --limit 5
echo.
echo ============================================================
echo   同步作業完成！可雙擊 start.bat 開啟後台填寫歌回時間軸。
echo ============================================================
echo.
pause
