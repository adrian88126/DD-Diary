"""後台：資料庫備份與還原"""
import json

from flask import render_template, request, redirect, url_for, flash, jsonify, send_file, current_app

from app.blueprints.admin import admin_bp
from app.blueprints.admin._common import redirect_with_args, VALID_VIDEO_TYPES
from app.services import (
    vtuber_service, song_service, artist_service, video_service,
    record_service, activity_service, youtube_service, diagnostics_service,
    clip_service
)
from app.extensions import db

# --- Database Backup & Restore ---
def _get_active_db_path():
    import os
    uri = current_app.config.get('SQLALCHEMY_DATABASE_URI', '')
    if uri.startswith('sqlite:///'):
        p = uri[len('sqlite:///'):]
        if os.path.exists(p):
            return p
        instance_p = os.path.join(current_app.instance_path, os.path.basename(p))
        if os.path.exists(instance_p):
            return instance_p
        root_p = os.path.join(current_app.root_path, '..', os.path.basename(p))
        if os.path.exists(root_p):
            return os.path.abspath(root_p)
        return p
    return None

def _sqlite_backup(src_path, dest_path):
    """用 SQLite 內建 backup API 製作一致的快照（複製途中有寫入也不會得到損壞的檔案）。"""
    import sqlite3
    src = sqlite3.connect(src_path)
    try:
        dest = sqlite3.connect(dest_path)
        try:
            src.backup(dest)
        finally:
            dest.close()
    finally:
        src.close()


@admin_bp.route('/backup/export', methods=['GET'])
def backup_export():
    import io
    import os
    import tempfile
    from datetime import datetime
    db_path = _get_active_db_path()
    if not db_path or not os.path.exists(db_path):
        flash('找不到 SQLite 資料庫檔案！', 'danger')
        return redirect(url_for('admin.diagnostics'))

    with tempfile.TemporaryDirectory() as tmpdir:
        snapshot = os.path.join(tmpdir, 'snapshot.db')
        _sqlite_backup(db_path, snapshot)
        with open(snapshot, 'rb') as f:
            data = io.BytesIO(f.read())

    timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
    filename = f"vtuber_songs_backup_{timestamp}.db"
    return send_file(
        data,
        as_attachment=True,
        download_name=filename,
        mimetype='application/x-sqlite3'
    )

@admin_bp.route('/backup/import', methods=['POST'])
def backup_import():
    import os
    import sqlite3
    from datetime import datetime
    from pathlib import Path

    file = request.files.get('backup_file')
    if not file or not file.filename:
        flash('請選擇要還原的 .db 備份檔案！', 'warning')
        return redirect(url_for('admin.diagnostics'))

    db_path = _get_active_db_path()
    if not db_path:
        flash('無法識別系統資料庫路徑！', 'danger')
        return redirect(url_for('admin.diagnostics'))

    abs_db_path = os.path.abspath(db_path)
    tmp_path = abs_db_path + '.upload.tmp'
    if os.path.exists(tmp_path):
        os.remove(tmp_path)

    try:
        # 先寫入暫存檔再完成所有格式與結構驗證，確保原資料庫不會受損
        file.save(tmp_path)

        with open(tmp_path, 'rb') as f:
            header = f.read(16)
        if not header.startswith(b'SQLite format 3\x00'):
            flash('匯入失敗：上傳的檔案非有效的 SQLite 格式資料庫！', 'danger')
            return redirect(url_for('admin.diagnostics'))

        ro_uri = Path(tmp_path).as_uri() + '?mode=ro'
        vconn = sqlite3.connect(ro_uri, uri=True, timeout=5.0)
        try:
            integrity = vconn.execute('PRAGMA integrity_check;').fetchall()
            if integrity != [('ok',)]:
                flash('匯入失敗：SQLite 檔案完整性檢查未通過！', 'danger')
                return redirect(url_for('admin.diagnostics'))

            existing_tables = {
                row[0]
                for row in vconn.execute(
                    "SELECT name FROM sqlite_master WHERE type='table'"
                ).fetchall()
            }
            required_tables = {'vtubers', 'songs', 'artists', 'videos', 'singing_records'}
            missing_tables = sorted(required_tables - existing_tables)
            if missing_tables:
                flash(
                    f"匯入失敗：備份檔缺少必要資料表 ({', '.join(missing_tables)})！",
                    'danger',
                )
                return redirect(url_for('admin.diagnostics'))
        finally:
            vconn.close()

        # 驗證完全通過後，先建立現有資料庫安全快照備份再原子替換
        if os.path.exists(abs_db_path):
            backup_dir = os.path.join(os.path.dirname(abs_db_path), 'backups')
            os.makedirs(backup_dir, exist_ok=True)
            auto_bak = os.path.join(
                backup_dir, f"pre_restore_{datetime.now().strftime('%Y%m%d_%H%M%S')}.db"
            )
            _sqlite_backup(abs_db_path, auto_bak)

        db.session.remove()
        db.engine.dispose()

        os.replace(tmp_path, abs_db_path)
        flash('資料庫已成功還原！系統已為您自動備份前一份資料庫至 backups/ 資料夾。', 'success')
    except sqlite3.DatabaseError:
        flash('匯入失敗：上傳的檔案無法作為有效 SQLite 資料庫讀取！', 'danger')
    except Exception as e:
        flash(f'還原過程發生錯誤: {str(e)}', 'danger')
    finally:
        if os.path.exists(tmp_path):
            try:
                os.remove(tmp_path)
            except OSError:
                pass

    return redirect(url_for('admin.diagnostics'))
