"""資料庫結構升級（輕量版遷移機制）

資料表結構以 ``app/models/`` 的 ORM 模型為唯一來源：

* ``create_all`` 只會補上缺少的資料表與索引，不會修改既有欄位。
* 既有資料表要新增欄位或搬移資料時，在 ``MIGRATIONS`` 末尾追加一個步驟。
  每個步驟都必須可重複執行（先檢查再修改），因為 ``database_dump.sql``
  還原出來的資料庫不會保留 ``PRAGMA user_version``，步驟可能會被再跑一次。

應用程式啟動時（``create_app``）會自動執行 ``upgrade_schema``。
"""
from sqlalchemy import text

from app.extensions import db


def _column_names(conn, table):
    return {row[1] for row in conn.execute(text(f"PRAGMA table_info({table})"))}


def _m001_create_missing_tables_and_indexes(conn):
    db.metadata.create_all(bind=conn, checkfirst=True)


def _m002_vtuber_is_active(conn):
    """新增 vtubers.is_active；原本寫死在程式裡排除的「星璃」設為停止更新。"""
    if "is_active" in _column_names(conn, "vtubers"):
        return
    conn.execute(text("ALTER TABLE vtubers ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT 1"))
    conn.execute(text(
        "UPDATE vtubers SET is_active = 0 "
        "WHERE name_main LIKE '%星璃%' OR name_zh LIKE '%星璃%'"
    ))


def _m003_drop_vtuber_songs(conn):
    """移除舊的「代表曲／可點歌曲」對照表：前台自 2026-11 起不再顯示、後台也無編輯介面，
    歌單改由實際演唱紀錄產生。移除前的資料保留在 backups/ 的資料庫備份中。"""
    conn.execute(text("DROP TABLE IF EXISTS vtuber_songs"))


MIGRATIONS = [
    (1, _m001_create_missing_tables_and_indexes),
    (2, _m002_vtuber_is_active),
    (3, _m003_drop_vtuber_songs),
]

LATEST_VERSION = MIGRATIONS[-1][0]


def upgrade_schema(engine=None):
    """依序執行尚未套用的遷移步驟，回傳執行後的版本號。"""
    engine = engine or db.engine
    if engine.dialect.name != "sqlite":
        db.metadata.create_all(bind=engine)
        return LATEST_VERSION

    with engine.begin() as conn:
        current = conn.execute(text("PRAGMA user_version")).scalar() or 0
        # 舊資料庫（或從 SQL 快照還原的資料庫）沒有版本號：從頭跑一次所有可重複執行的步驟
        for version, step in MIGRATIONS:
            if version > current:
                step(conn)
        if current < LATEST_VERSION:
            conn.execute(text(f"PRAGMA user_version = {LATEST_VERSION}"))
    # 釋放升級時建立的連線，避免 Windows 上資料庫檔案被鎖住（例如測試的暫存資料庫無法刪除）
    engine.dispose()
    return LATEST_VERSION
