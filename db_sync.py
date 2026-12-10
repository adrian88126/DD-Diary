"""SQLite <-> plain-text SQL snapshot helper for Git-friendly database sync."""
import argparse
from datetime import datetime
import os
from pathlib import Path
import shutil
import sqlite3
import sys

DEFAULT_DB_PATH = "vtuber_songs.db"
DEFAULT_DUMP_PATH = "database_dump.sql"
REQUIRED_TABLES = ("vtubers", "songs", "artists", "videos", "singing_records")


def _get_user_tables(conn: sqlite3.Connection) -> list[str]:
    rows = conn.execute(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
    ).fetchall()
    return sorted(row[0] for row in rows)


def _validate_required_tables(tables: list[str], source_label: str) -> None:
    missing = [tbl for tbl in REQUIRED_TABLES if tbl not in tables]
    if missing:
        raise ValueError(f"{source_label} 缺少必要資料表：{', '.join(missing)}")


def dump_database(
    db_path: str = DEFAULT_DB_PATH, dump_path: str = DEFAULT_DUMP_PATH
) -> dict:
    """Export SQLite database into an atomic UTF-8 plain-text SQL script."""
    abs_db = os.path.abspath(db_path)
    abs_dump = os.path.abspath(dump_path)

    if not os.path.exists(abs_db):
        raise FileNotFoundError(f"找不到來源資料庫檔案：{abs_db}")
    if os.path.getsize(abs_db) <= 0:
        raise ValueError(f"來源資料庫檔案為空：{abs_db}")

    ro_uri = Path(abs_db).as_uri() + "?mode=ro"
    conn = sqlite3.connect(ro_uri, uri=True, timeout=10.0)
    try:
        integrity = conn.execute("PRAGMA integrity_check;").fetchall()
        if integrity != [("ok",)]:
            raise ValueError(f"來源資料庫完整性檢查失敗：{integrity}")

        tables = _get_user_tables(conn)
        _validate_required_tables(tables, "來源資料庫")

        dump_lines = list(conn.iterdump())
    finally:
        conn.close()

    if not dump_lines:
        raise ValueError(f"SQL 匯出內容為空：{abs_db}")

    sql_text = "\n".join(dump_lines) + "\n"
    if not sql_text.endswith("COMMIT;\n"):
        raise ValueError("SQL 匯出未以 COMMIT; 結尾，檔案可能不完整")

    dump_dir = os.path.dirname(abs_dump)
    if dump_dir:
        os.makedirs(dump_dir, exist_ok=True)

    tmp_dump = abs_dump + ".tmp"
    try:
        with open(tmp_dump, "w", encoding="utf-8", newline="\n") as f:
            f.write(sql_text)
        os.replace(tmp_dump, abs_dump)
    except Exception:
        if os.path.exists(tmp_dump):
            os.remove(tmp_dump)
        raise

    return {
        "db_path": abs_db,
        "dump_path": abs_dump,
        "lines": len(dump_lines),
        "bytes": len(sql_text.encode("utf-8")),
        "tables": tables,
    }


def restore_database(
    dump_path: str = DEFAULT_DUMP_PATH,
    db_path: str = DEFAULT_DB_PATH,
    *,
    if_missing: bool = False,
    force: bool = False,
) -> dict:
    """Restore an SQLite database atomically from a plain-text SQL dump."""
    abs_dump = os.path.abspath(dump_path)
    abs_db = os.path.abspath(db_path)

    db_exists = os.path.exists(abs_db) and os.path.getsize(abs_db) > 0
    if db_exists:
        if if_missing:
            return {"restored": False, "skipped": True, "db_path": abs_db}
        if not force:
            raise FileExistsError(
                f"目標資料庫已存在：{abs_db}（若確定要覆寫，請加上 --force）"
            )

    if not os.path.exists(abs_dump):
        raise FileNotFoundError(f"找不到 SQL 快照檔案：{abs_dump}")
    if os.path.getsize(abs_dump) <= 0:
        raise ValueError(f"SQL 快照檔案為空：{abs_dump}")

    with open(abs_dump, "r", encoding="utf-8") as f:
        sql_text = f.read()

    if not sql_text.strip():
        raise ValueError(f"SQL 快照內容為空：{abs_dump}")

    db_dir = os.path.dirname(abs_db)
    if db_dir:
        os.makedirs(db_dir, exist_ok=True)

    tmp_db_path = abs_db + ".restore.tmp"
    if os.path.exists(tmp_db_path):
        os.remove(tmp_db_path)

    conn = None
    tables: list[str] = []
    try:
        conn = sqlite3.connect(tmp_db_path, timeout=10.0)
        conn.execute("PRAGMA foreign_keys=OFF;")
        conn.executescript(sql_text)
        conn.execute("PRAGMA foreign_keys=ON;")

        integrity = conn.execute("PRAGMA integrity_check;").fetchall()
        if integrity != [("ok",)]:
            raise ValueError(f"還原資料庫完整性檢查失敗：{integrity}")

        fk_errors = conn.execute("PRAGMA foreign_key_check;").fetchall()
        if fk_errors:
            raise ValueError(f"還原資料庫外鍵檢查失敗：{fk_errors[:5]}")

        tables = _get_user_tables(conn)
        _validate_required_tables(tables, "還原資料庫")
    except Exception:
        if conn is not None:
            conn.close()
            conn = None
        if os.path.exists(tmp_db_path):
            os.remove(tmp_db_path)
        raise
    finally:
        if conn is not None:
            conn.close()

    backup_path = None
    if os.path.exists(abs_db) and os.path.getsize(abs_db) > 0:
        backup_dir = os.path.join(db_dir or ".", "backups")
        os.makedirs(backup_dir, exist_ok=True)
        timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
        backup_path = os.path.join(backup_dir, f"pre_sql_restore_{timestamp}.db")
        shutil.copy2(abs_db, backup_path)

    os.replace(tmp_db_path, abs_db)
    return {
        "restored": True,
        "skipped": False,
        "db_path": abs_db,
        "tables": tables,
        "backup_path": backup_path,
    }


# ---------------------------------------------------------------------------
# 發布前差異摘要：比較「上次提交的 database_dump.sql」與目前的資料庫，
# 讓發布者在推送前確認這次到底改了什麼（例如是不是少了一位主播）。
# ---------------------------------------------------------------------------
SUMMARY_TABLES = (
    ("vtubers", "主播"),
    ("videos", "影片"),
    ("singing_records", "歌唱紀錄"),
    ("songs", "歌曲"),
    ("artists", "原唱歌手"),
    ("clips", "切片"),
    ("clip_authors", "剪輯師"),
    ("activities", "活動紀錄"),
)
IGNORED_DIFF_COLUMNS = {"created_at", "updated_at"}
SAMPLE_LIMIT = 8


def _load_dump_from_git(ref: str, dump_path: str) -> str | None:
    import subprocess

    try:
        res = subprocess.run(
            ["git", "show", f"{ref}:{dump_path.replace(os.sep, '/')}"],
            capture_output=True,
            check=False,
        )
    except FileNotFoundError:
        return None
    if res.returncode != 0:
        return None
    return res.stdout.decode("utf-8")


def _rows_by_key(conn: sqlite3.Connection, table: str) -> dict:
    cols = [r[1] for r in conn.execute(f"PRAGMA table_info({table})")]
    if not cols:
        return {}
    key = "id" if "id" in cols else cols[0]
    keep = [c for c in cols if c not in IGNORED_DIFF_COLUMNS]
    key_idx = keep.index(key)
    rows = conn.execute(f"SELECT {', '.join(keep)} FROM {table}").fetchall()
    return {row[key_idx]: row for row in rows}


def summarize_changes(
    db_path: str = DEFAULT_DB_PATH,
    dump_path: str = DEFAULT_DUMP_PATH,
    base_ref: str = "HEAD",
    base_sql: str | None = None,
) -> dict:
    """比較 base（預設為 git HEAD 的 SQL 快照）與目前資料庫，回傳各表的新增／刪除／修改。"""
    if base_sql is None:
        base_sql = _load_dump_from_git(base_ref, dump_path)
    if base_sql is None:
        return {"available": False, "reason": f"找不到 {base_ref}:{dump_path}（第一次發布或不在 Git 儲存庫中）"}

    base = sqlite3.connect(":memory:")
    base.executescript(base_sql)
    abs_db = os.path.abspath(db_path)
    cur = sqlite3.connect(Path(abs_db).as_uri() + "?mode=ro", uri=True, timeout=10.0)
    try:
        tables = []
        for table, label in SUMMARY_TABLES:
            before = _rows_by_key(base, table)
            after = _rows_by_key(cur, table)
            added = [k for k in after if k not in before]
            removed = [k for k in before if k not in after]
            modified = [k for k in after if k in before and after[k] != before[k]]
            tables.append({
                "table": table,
                "label": label,
                "before": len(before),
                "after": len(after),
                "added": added,
                "removed": removed,
                "modified": modified,
            })
        by_table = {t["table"]: t for t in tables}

        def vt_names(conn):
            return {r[0]: r[1] for r in conn.execute("SELECT id, name_main FROM vtubers")}

        names_after = vt_names(cur)
        names_before = vt_names(base)

        # 新增的歌唱紀錄依主播統計
        new_records_by_vtuber: dict[str, int] = {}
        added_ids = by_table["singing_records"]["added"]
        if added_ids:
            placeholders = ",".join("?" * len(added_ids))
            for vt_id, n in cur.execute(
                f"SELECT vtuber_id, COUNT(*) FROM record_vtubers WHERE record_id IN ({placeholders}) GROUP BY vtuber_id",
                added_ids,
            ):
                new_records_by_vtuber[names_after.get(vt_id, f"#{vt_id}")] = n

        def sample(conn, table, col, keys, key_col="id"):
            keys = list(keys)[:SAMPLE_LIMIT]
            if not keys:
                return []
            placeholders = ",".join("?" * len(keys))
            return [r[0] for r in conn.execute(
                f"SELECT {col} FROM {table} WHERE {key_col} IN ({placeholders})", keys
            )]

        samples = {
            "new_videos": sample(cur, "videos", "title", by_table["videos"]["added"], "video_id"),
            "new_songs": sample(cur, "songs", "title_main", by_table["songs"]["added"]),
            "removed_vtubers": [names_before.get(k, f"#{k}") for k in by_table["vtubers"]["removed"]],
            "removed_songs": sample(base, "songs", "title_main", by_table["songs"]["removed"]),
            "removed_videos": sample(base, "videos", "title", by_table["videos"]["removed"], "video_id"),
        }
    finally:
        base.close()
        cur.close()

    warnings = []
    for t in tables:
        if t["removed"]:
            warnings.append(f"{t['label']}少了 {len(t['removed'])} 筆")
    return {
        "available": True,
        "base_ref": base_ref,
        "tables": tables,
        "new_records_by_vtuber": new_records_by_vtuber,
        "samples": samples,
        "warnings": warnings,
        "changed": any(t["added"] or t["removed"] or t["modified"] for t in tables),
    }


def format_summary(summary: dict) -> str:
    if not summary.get("available"):
        return f"[i] 無法產生差異摘要：{summary.get('reason')}"
    lines = [f"與上次發布（{summary['base_ref']}）相比："]
    if not summary["changed"]:
        lines.append("  資料沒有任何變動。")
        return "\n".join(lines)
    for t in summary["tables"]:
        if not (t["added"] or t["removed"] or t["modified"]):
            continue
        parts = []
        if t["added"]:
            parts.append(f"+{len(t['added'])}")
        if t["removed"]:
            parts.append(f"-{len(t['removed'])}")
        if t["modified"]:
            parts.append(f"修改 {len(t['modified'])}")
        lines.append(f"  {t['label']}：{t['before']} -> {t['after']}（{', '.join(parts)}）")
    if summary["new_records_by_vtuber"]:
        per_vt = "、".join(f"{name} +{n}" for name, n in summary["new_records_by_vtuber"].items())
        lines.append(f"  新增歌唱紀錄：{per_vt}")
    s = summary["samples"]
    for key, label in (("new_videos", "新影片"), ("new_songs", "新歌曲")):
        if s[key]:
            lines.append(f"  {label}：" + "、".join(s[key]) + (" …" if len(s[key]) >= SAMPLE_LIMIT else ""))
    if summary["warnings"]:
        lines.append("")
        lines.append("  [!] 注意：" + "；".join(summary["warnings"]) + "。請確認是否為預期中的刪除或合併。")
        for key, label in (("removed_vtubers", "被移除的主播"), ("removed_videos", "被移除的影片"), ("removed_songs", "被移除的歌曲")):
            if s[key]:
                lines.append(f"      {label}：" + "、".join(s[key]) + (" …" if len(s[key]) >= SAMPLE_LIMIT else ""))
    return "\n".join(lines)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="DDDiary SQLite <-> plain-text SQL snapshot sync tool."
    )
    sub = parser.add_subparsers(dest="command", required=True)

    p_dump = sub.add_parser("dump", help="Dump SQLite database to plain-text SQL.")
    p_dump.add_argument("--db", default=DEFAULT_DB_PATH, help="Source SQLite DB path.")
    p_dump.add_argument(
        "--dump", default=DEFAULT_DUMP_PATH, help="Target plain-text SQL dump path."
    )

    p_restore = sub.add_parser(
        "restore", help="Restore SQLite database from plain-text SQL dump."
    )
    p_restore.add_argument(
        "--db", default=DEFAULT_DB_PATH, help="Target SQLite DB path."
    )
    p_restore.add_argument(
        "--dump", default=DEFAULT_DUMP_PATH, help="Source plain-text SQL dump path."
    )
    p_restore.add_argument(
        "--if-missing",
        action="store_true",
        help="Only restore when target SQLite DB does not exist or is empty.",
    )
    p_restore.add_argument(
        "--force",
        action="store_true",
        help="Overwrite existing target SQLite DB (auto-creates pre-restore backup).",
    )
    p_diff = sub.add_parser(
        "diff", help="Summarize changes between the committed SQL dump and the current DB."
    )
    p_diff.add_argument("--db", default=DEFAULT_DB_PATH, help="Current SQLite DB path.")
    p_diff.add_argument(
        "--dump", default=DEFAULT_DUMP_PATH, help="SQL dump path tracked in Git."
    )
    p_diff.add_argument("--base", default="HEAD", help="Git ref to compare against.")
    p_diff.add_argument(
        "--exit-code",
        action="store_true",
        help="Exit with 2 when rows were removed from any summarized table.",
    )
    return parser


def main() -> int:
    parser = _build_parser()
    args = parser.parse_args()

    try:
        if args.command == "dump":
            print(f"[*] Exporting {args.db} -> {args.dump} ...")
            res = dump_database(db_path=args.db, dump_path=args.dump)
            size_kb = res["bytes"] / 1024.0
            print(
                f"[OK] SQL dump updated: {res['dump_path']} "
                f"({res['lines']} lines, {size_kb:.1f} KB, {len(res['tables'])} tables)"
            )
            return 0

        if args.command == "diff":
            summary = summarize_changes(db_path=args.db, dump_path=args.dump, base_ref=args.base)
            print(format_summary(summary))
            if args.exit_code and summary.get("warnings"):
                return 2
            return 0

        if args.command == "restore":
            res = restore_database(
                dump_path=args.dump,
                db_path=args.db,
                if_missing=args.if_missing,
                force=args.force,
            )
            if res.get("skipped"):
                print(f"[i] Target DB already exists, skipped restore: {res['db_path']}")
                return 0
            if res.get("backup_path"):
                print(f"[*] Pre-restore backup saved: {res['backup_path']}")
            print(
                f"[OK] Database restored: {res['db_path']} ({len(res['tables'])} tables)"
            )
            return 0
    except Exception as exc:
        print(f"[!] Error: {exc}", file=sys.stderr)
        return 1

    return 1


if __name__ == "__main__":
    sys.exit(main())
