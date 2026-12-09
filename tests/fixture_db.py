"""測試用資料庫：每次測試都在暫存資料夾準備一份副本，絕不動到正式的 vtuber_songs.db。

來源優先順序：
1. 本機的 vtuber_songs.db（用 SQLite backup API 複製，測的是你目前的資料）
2. 沒有本機資料庫時（剛 clone、CI）改從 database_dump.sql 還原

必須在匯入 ``app`` 之前呼叫 ``prepare_test_database()``，因為 ``app.config``
在匯入時就會讀取 ``DATABASE_URL``。子行程（例如 build_static.py）會繼承這個環境變數。
"""
import atexit
import os
import shutil
import sqlite3
import tempfile

ENV_KEY = "VTSONG_TEST_DB"
PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
LOCAL_DB = os.path.join(PROJECT_ROOT, "vtuber_songs.db")
DUMP_FILE = os.path.join(PROJECT_ROOT, "database_dump.sql")


def prepare_test_database() -> str:
    existing = os.environ.get(ENV_KEY)
    if existing and os.path.exists(existing):
        return existing

    tmpdir = tempfile.mkdtemp(prefix="vtsong_test_")
    atexit.register(shutil.rmtree, tmpdir, ignore_errors=True)
    test_db = os.path.join(tmpdir, "vtuber_songs.db")

    if os.path.exists(LOCAL_DB) and os.path.getsize(LOCAL_DB) > 0:
        src = sqlite3.connect(LOCAL_DB)
        dest = sqlite3.connect(test_db)
        try:
            src.backup(dest)
        finally:
            dest.close()
            src.close()
        source = "本機 vtuber_songs.db"
    elif os.path.exists(DUMP_FILE):
        from db_sync import restore_database

        restore_database(DUMP_FILE, test_db, force=True)
        source = "database_dump.sql"
    else:
        raise FileNotFoundError("找不到 vtuber_songs.db 或 database_dump.sql，無法建立測試資料庫")

    os.environ[ENV_KEY] = test_db
    os.environ["DATABASE_URL"] = "sqlite:///" + test_db.replace("\\", "/")
    print(f"🧪 測試資料庫：暫存副本（來源：{source}）")
    return test_db


def test_db_path() -> str:
    return os.environ.get(ENV_KEY) or prepare_test_database()
